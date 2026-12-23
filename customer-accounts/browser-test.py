"""Synthetic workbook/browser tests; no private data, no hosted writes."""
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright, expect
from openpyxl import Workbook, load_workbook

def make_workbook(path):
    w=Workbook()
    w.active.title='data'
    w.active.append(['catalog']);w.active.append(['barcode','name','price']);w.active.append(['TEST-001','Synthetic product',100])
    c=w.create_sheet('بيانات العملاء')
    c.append(['customers']);c.append([]);c.append(['code','name']);c.append(['C1','Synthetic customer','','',0,'','','',0,'2026-12-01','نشط'])
    a=w.create_sheet('أرشيف الفواتير');a.append([]);a.append([]);a.append(['id'])
    a.append(['INV-001','2026-12-01','2026-12-10','C1','Synthetic customer','فاتورة',1,'Synthetic product',2,100,0,200,0,200,0,200,'','TEST-001'])
    r=w.create_sheet('التحصيلات');r.append([]);r.append([]);r.append(['id']);r.append(['REC-001','2026-12-01','INV-001','C1','Synthetic customer','نقدي',50,'','مرحّل',50])
    q=w.create_sheet('الشيكات');q.append([]);q.append([]);q.append(['id']);q.append(['CHQ-001','2026-12-01','INV-001','C1','Synthetic customer','0001','Test bank',25,'2026-12-10','مستلم',None,None,'صالح',0])
    w.save(path)

def main():
    class Handler(SimpleHTTPRequestHandler):
        def __init__(self,*a,**kw):super().__init__(*a,directory=str(Path(__file__).resolve().parent),**kw)
    server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
    Thread(target=server.serve_forever,daemon=True).start()
    url=f'http://127.0.0.1:{server.server_port}/'
    with TemporaryDirectory() as tmp,sync_playwright() as p:
        path=Path(tmp)/'synthetic.xlsx';make_workbook(path)
        b=p.chromium.launch();errors=[]
        page=b.new_page(viewport={'width':1440,'height':900});page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(url)
        expect(page.get_by_role('heading',name='لوحة المتابعة')).to_be_visible()
        with page.expect_file_chooser() as chooser:page.locator('header [data-action=open-import]').click()
        chooser.value.set_files(path)
        expect(page.get_by_role('heading',name='مراجعة استيراد Excel')).to_be_visible(timeout=20000)
        expect(page.locator('dialog .error')).to_have_count(0)
        page.get_by_role('button',name='اعتماد الاستيراد في مساحة فارغة').click()
        expect(page.locator('dialog')).not_to_be_visible()
        db=page.evaluate("JSON.parse(localStorage.getItem('ledge-customer-accounts-v1'))")
        assert [len(db[k]) for k in ['products','customers','invoices','receipts','cheques']]==[1,1,1,1,1]
        expect(page.locator('.notification-count')).to_have_text('2')
        expect(page.locator('#payment-floating')).to_be_visible()
        page.get_by_role('button',name='إغلاق التنبيه',exact=True).click()
        expect(page.locator('#payment-floating')).not_to_be_visible()
        page.get_by_label('جرس الإشعارات').click()
        expect(page.locator('.notification-list')).to_contain_text('INV-001')
        expect(page.locator('.notification-list')).to_contain_text('CHQ-001')
        page.get_by_role('button',name='عرض جميع التنبيهات',exact=True).click()
        expect(page.get_by_role('heading',name='خطة الدفعات وتنبيهات السداد')).to_be_visible()
        page.goto(url+'#dashboard')
        page.reload();expect(page.get_by_role('heading',name='لوحة المتابعة')).to_be_visible()
        # The fixed frame must keep its dimensions across routes and the sidebar must
        # expose every section without a More menu.
        header=page.locator('.top').bounding_box()
        assert round(header['height'])==56
        assert round(page.locator('#side').bounding_box()['width'])==224
        page.get_by_role('button',name='طي القائمة',exact=True).click()
        assert round(page.locator('#side').bounding_box()['width'])==64
        page.get_by_role('button',name='توسيع القائمة',exact=True).click()
        page.get_by_role('button',name='البيانات الأساسية',exact=True).click()
        expect(page.get_by_role('link',name='بيانات العملاء')).to_be_visible()
        page.get_by_role('button',name='العمليات',exact=True).click()
        expect(page.get_by_role('link',name='بيانات العملاء')).not_to_be_visible()
        page.get_by_role('link',name='أرشيف الفواتير').click()
        after=page.locator('.top').bounding_box()
        assert [round(header[k]) for k in ['x','y','width','height']]==[round(after[k]) for k in ['x','y','width','height']], (header, after)
        assert page.evaluate("document.fonts.check('14px Cairo')")
        page.get_by_role('button',name='عرض / طباعة').click()
        expect(page.get_by_role('button',name='طباعة A4')).to_be_visible()
        page.get_by_role('button',name='إغلاق',exact=True).first.click()
        # Regression: the aging route must render the page, not invoke the domain model with no DB.
        page.get_by_role('button',name='المتابعة والتقارير',exact=True).click()
        page.get_by_role('link',name='أعمار الديون',exact=True).click()
        expect(page.get_by_role('heading',name='أعمار الديون',exact=True)).to_be_visible()
        expect(page.locator('#main').get_by_text('INV-001',exact=True)).to_be_visible()
        expect(page.locator('#main').get_by_text('150.00 ج.م',exact=True).first).to_be_visible()
        # The same table has an anchored Excel-like column filter and Latin numbers.
        page.get_by_role('button',name='فلتر العميل',exact=True).click()
        expect(page.get_by_role('dialog',name='فلتر العميل')).to_be_visible()
        page.locator('#filter-all').uncheck()
        page.get_by_role('button',name='تطبيق',exact=True).click()
        expect(page.get_by_text('لا توجد بيانات',exact=True)).to_be_visible()
        page.get_by_role('button',name='مسح الفلاتر').click()
        expect(page.locator('#main').get_by_text('INV-001',exact=True)).to_be_visible()
        # Settings are directly accessible even with administration collapsed.
        page.get_by_role('button',name='إعدادات النظام',exact=True).click()
        expect(page.get_by_role('heading',name='إعدادات النظام')).to_be_visible()
        page.locator('input[name=name]').fill('Synthetic Company')
        page.locator('input[name=taxDefault]').fill('14')
        page.get_by_role('button',name='حفظ الإعدادات',exact=True).first.click()
        expect(page.get_by_text('تم حفظ إعدادات المنشأة',exact=True)).to_be_visible()
        assert page.evaluate("JSON.parse(localStorage.getItem('ledge-customer-accounts-v1')).settings.taxDefault")==14
        # Updating with the same sheet does not duplicate documents.
        with page.expect_file_chooser() as chooser:page.locator('header [data-action=open-import]').click()
        chooser.value.set_files(path)
        expect(page.get_by_role('heading',name='مراجعة تحديث Excel')).to_be_visible()
        expect(page.locator('dialog .error')).to_have_count(0)
        page.get_by_role('button',name='اعتماد التحديث دون تكرار').click()
        expect(page.locator('dialog')).not_to_be_visible()
        db=page.evaluate("JSON.parse(localStorage.getItem('ledge-customer-accounts-v1'))")
        assert [len(db[k]) for k in ['products','customers','invoices','receipts','cheques']]==[1,1,1,1,1]
        assert db['settings']['name']=='Synthetic Company'
        # Every declared page still renders after the visual refactor.
        for route in ['dashboard','customers','products','invoice','invoices','receipts','cheques','returns','statement','aging','alerts','movements','settings','imports']:
            page.goto(url+'#'+route)
            expect(page.locator('#workspace-title')).to_be_visible()
            expect(page.locator('#main')).not_to_be_empty()
            expect(page.locator('#main [data-action=export-page]')).to_be_visible()
            with page.expect_download() as download:page.locator('#main [data-action=export-page]').click()
            target=Path(tmp)/'page.xlsx';download.value.save_as(target)
            assert load_workbook(target,read_only=True).sheetnames
            page.locator('#main [data-action=print-page]').click()
            expect(page.locator('dialog .report-print')).to_be_visible()
            page.locator('dialog [data-action=close-dialog]').last.click()
        page.goto(url+'#aging')
        with page.expect_download() as download:page.locator('#main [data-action=export-all]').click()
        target=Path(tmp)/'complete.xlsx';download.value.save_as(target)
        complete=load_workbook(target,read_only=True,data_only=True)
        assert len(complete.sheetnames)==20 and complete['data']['C3'].value==100
        assert complete['أعمار الديون']['H4'].value==150
        blank=b.new_page();blank.goto(url)
        with blank.expect_file_chooser() as chooser:blank.locator('header [data-action=open-import]').click()
        chooser.value.set_files(target)
        expect(blank.locator('dialog [data-action=confirm-restore]')).to_be_visible()
        blank.locator('dialog [data-action=confirm-restore]').click()
        expect(blank.locator('dialog')).not_to_be_visible()
        restored=blank.evaluate("JSON.parse(localStorage.getItem('ledge-customer-accounts-v1'))")
        assert {k:v for k,v in db.items() if k!='revision'}=={k:v for k,v in restored.items() if k!='revision'}
        blank.close()

        page.close()
        page=b.new_page(viewport={'width':390,'height':844});page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(url)
        page.get_by_role('button',name='القائمة',exact=True).click()
        expect(page.get_by_role('navigation',name='أقسام النظام')).to_be_visible()
        page.get_by_role('button',name='المتابعة والتقارير',exact=True).click()
        expect(page.get_by_role('link',name='كشف حساب عميل')).to_be_visible()
        page.get_by_role('button',name='إغلاق القائمة',exact=True).first.click()
        expect(page.get_by_role('navigation',name='أقسام النظام')).not_to_be_visible()
        page.get_by_role('button',name='بيانات تجريبية فارغة').click()
        expect(page.get_by_text('تم تجهيز عميل وصنف تجريبيين')).to_be_visible()
        page.locator('.quick-new summary').click();page.get_by_role('button',name='فاتورة مبيعات',exact=True).click()
        expect(page.get_by_role('heading',name='فاتورة مبيعات جديدة')).to_be_visible()
        page.locator('select[name=customerId]').select_option('DEMO-1')
        page.locator('#barcode').fill('DEMO-100');page.locator('#barcode').press('Enter')
        page.locator('#barcode').fill('DEMO-100');page.locator('#barcode').press('Enter')
        expect(page.get_by_label('كمية البند 1')).to_have_value('2')
        page.get_by_role('button',name='لصق أكواد وكميات').click()
        page.get_by_label('أكواد الأصناف').fill('DEMO-100\nMISSING')
        page.get_by_label('الكميات',exact=True).fill('3\n1')
        page.get_by_role('button',name='إضافة البنود').click()
        expect(page.locator('#bulk-invoice-error')).to_contain_text('MISSING')
        expect(page.get_by_label('كمية البند 1')).to_have_value('2')
        assert page.evaluate("JSON.parse(localStorage.getItem('ledge-customer-accounts-v1')).invoices.length")==0
        page.get_by_label('أكواد الأصناف').fill('DEMO-100\nDEMO-100')
        page.get_by_label('الكميات',exact=True).fill('3\n1')
        page.get_by_role('button',name='إضافة البنود').click()
        expect(page.get_by_label('كمية البند 1')).to_have_value('6')
        page.get_by_role('button',name='لصق أكواد وكميات').click()
        page.get_by_label('أكواد الأصناف').fill('DEMO-100\t2')
        page.get_by_role('button',name='إضافة البنود').click()
        expect(page.get_by_label('كمية البند 1')).to_have_value('8')
        page.get_by_role('button',name='حفظ الفاتورة').click()
        expect(page.get_by_role('heading',name='أرشيف الفواتير')).to_be_visible()
        assert page.evaluate("JSON.parse(localStorage.getItem('ledge-customer-accounts-v1')).invoices[0].total")==100000
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
        assert not errors,errors
        b.close()
    server.shutdown()
if __name__=='__main__':main()
