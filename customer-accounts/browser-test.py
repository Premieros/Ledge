"""Synthetic workbook/browser tests; no private data, no hosted writes."""
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright, expect
from openpyxl import Workbook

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
        with page.expect_file_chooser() as chooser:page.get_by_role('button',name='استيراد Excel',exact=True).click()
        chooser.value.set_files(path)
        expect(page.get_by_role('heading',name='مراجعة استيراد Excel')).to_be_visible(timeout=20000)
        expect(page.locator('dialog .error')).to_have_count(0)
        page.get_by_role('button',name='اعتماد الاستيراد في مساحة فارغة').click()
        expect(page.locator('dialog')).not_to_be_visible()
        db=page.evaluate("JSON.parse(localStorage.getItem('ledge-customer-accounts-v1'))")
        assert [len(db[k]) for k in ['products','customers','invoices','receipts','cheques']]==[1,1,1,1,1]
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
        page.get_by_role('button',name='＋ فاتورة').click()
        expect(page.get_by_role('heading',name='فاتورة مبيعات جديدة')).to_be_visible()
        page.locator('select[name=customerId]').select_option('DEMO-1')
        page.locator('#barcode').fill('DEMO-100');page.locator('#barcode').press('Enter')
        page.locator('#barcode').fill('DEMO-100');page.locator('#barcode').press('Enter')
        expect(page.get_by_label('كمية البند 1')).to_have_value('2')
        page.get_by_role('button',name='حفظ الفاتورة').click()
        expect(page.get_by_role('heading',name='أرشيف الفواتير')).to_be_visible()
        assert page.evaluate("JSON.parse(localStorage.getItem('ledge-customer-accounts-v1')).invoices[0].total")==25000
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
        assert not errors,errors
        b.close()
    server.shutdown()
if __name__=='__main__':main()
