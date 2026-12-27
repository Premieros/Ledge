"""Synthetic workbook/browser tests; no private data, no hosted writes."""
from pathlib import Path
from copy import deepcopy
import json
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

def verify_mobile_scroll(browser,url,seed,engine):
    # Real app, separate browser context and synthetic storage only.
    state=deepcopy(seed)
    state['products'] += [{'id':f'SCROLL-{i:02d}','name':f'Synthetic wide product name {i:02d}','price':12345,'active':True} for i in range(25)]
    context=browser.new_context(viewport={'width':390,'height':600},is_mobile=True,has_touch=True)
    context.add_init_script("localStorage.setItem('ledge-customer-accounts-v1',"+json.dumps(json.dumps(state,ensure_ascii=False))+")")
    page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    # Same frame across real routes, narrow phones, tablets and both orientations.
    for width,height in [(320,568),(390,844),(430,932),(768,1024),(1024,768),(844,390)]:
        page.set_viewport_size({'width':width,'height':height})
        frame=None
        for route in ['dashboard','products','settings']:
            page.goto(url+'#'+route)
            expect(page.locator('#workspace-title')).to_be_visible()
            header=page.locator('.top').bounding_box()
            assert round(header['height'])==56, (engine,width,height,header)
            current=[round(header[k]) for k in ['x','y','width','height']]
            if frame is not None: assert frame==current,(engine,width,height,route,frame,current)
            frame=current
            assert header['x']>=0 and header['x']+header['width']<=width+1, (engine,width,header)
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),(engine,width,height,route)
            main=page.locator('#main').bounding_box()
            assert main['x']>=-1 and main['x']+main['width']<=width+1, (engine,width,main)
    page.set_viewport_size({'width':390,'height':600})
    page.goto(url+'#products')
    table=page.locator('#main .table-wrap').first
    expect(table.locator('tbody tr')).to_have_count(20)
    assert table.evaluate('e=>e.scrollHeight-e.clientHeight')<=1, 'table creates a second vertical scroll surface'
    assert table.evaluate('e=>e.scrollWidth-e.clientWidth')>80, 'horizontal overflow fixture is missing'
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    page.evaluate("window.scrollTo({top:Math.max(0,document.querySelector('#main .table-wrap').getBoundingClientRect().top+scrollY-160),behavior:'instant'})")
    if engine=='chromium':
        cdp=context.new_cdp_session(page)
        def swipe(x1,y1,x2,y2):
            cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x1,'y':y1}]})
            for i in range(1,13):
                cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':x1+(x2-x1)*i/12,'y':y1+(y2-y1)*i/12}]})
                page.wait_for_timeout(20)
            cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
        before=page.evaluate('scrollY')
        swipe(190,490,190,230)
        page.wait_for_function('(start)=>scrollY>start+50',arg=before)
        page.wait_for_timeout(500)
        down=page.evaluate('scrollY')
        swipe(190,230,190,490)
        page.wait_for_function('(start)=>scrollY<start-50',arg=down)
        page.wait_for_timeout(400)
        assert table.evaluate('e=>e.scrollTop')==0
        page.evaluate("window.scrollTo({top:Math.max(0,document.querySelector('#main .table-wrap').getBoundingClientRect().top+scrollY-120),behavior:'instant'})")
        table.evaluate('e=>e.scrollLeft=0')
        swipe(70,320,320,320)
        page.wait_for_timeout(300)
        if abs(table.evaluate('e=>e.scrollLeft'))<25:
            swipe(320,320,70,320)
        page.wait_for_function("Math.abs(document.querySelector('#main .table-wrap').scrollLeft)>25")
    else:
        # Supported WebKit layout/scroll mechanics; no claim of native iPhone touch.
        table.locator('tbody tr').last.scroll_into_view_if_needed()
        assert page.evaluate('scrollY')>300
        assert table.evaluate('e=>e.scrollTop')==0
        table.evaluate('e=>e.scrollLeft= -e.scrollWidth')
        assert abs(table.evaluate('e=>e.scrollLeft'))>25
    # Drawer owns its scroll, releases document scrolling when closed.
    page.get_by_role('button',name='القائمة',exact=True).click()
    expect(page.locator('html')).to_have_class('overlay-scroll-lock')
    page.get_by_role('button',name='المتابعة والتقارير',exact=True).click()
    expect(page.get_by_role('navigation',name='أقسام النظام')).to_be_visible()
    expect(page.locator('html')).to_have_class('overlay-scroll-lock')
    page.get_by_role('button',name='إغلاق القائمة',exact=True).first.click()
    expect(page.locator('html')).not_to_have_class('overlay-scroll-lock')
    page.evaluate("window.scrollTo({top:0,behavior:'instant'})")
    page.wait_for_function('scrollY<2')
    # Filter opens without stealing input focus or forcing keyboard; it stays within a shortened viewport.
    table.evaluate('e=>e.scrollLeft=0')
    page.get_by_role('button',name='فلتر الباركود',exact=True).click()
    popup=page.locator('#column-popover')
    expect(popup).to_be_visible()
    assert page.evaluate("document.activeElement?.id!=='filter-search'")
    page.set_viewport_size({'width':390,'height':480})
    box=popup.bounding_box()
    assert box['y']>=0 and box['y']+box['height']<=481,box
    page.get_by_label('بحث في القيم').fill('SCROLL-24')
    expect(popup.get_by_text('SCROLL-24',exact=True)).to_be_visible()
    page.get_by_role('button',name='إغلاق الفلتر',exact=True).click()
    # Long form dialog: the body can scroll independently while the header and footer remain accessible.
    page.locator('.quick-new summary').click()
    page.get_by_role('button',name='عميل جديد',exact=True).click()
    dialog=page.locator('#dialog')
    section=dialog.locator(':scope > section')
    expect(dialog).to_be_visible()
    expect(page.locator('html')).to_have_class('overlay-scroll-lock')
    assert section.evaluate('e=>e.scrollHeight-e.clientHeight')>80
    if engine=='chromium':
        b=section.bounding_box()
        swipe(round(b['x']+b['width']/2),round(b['y']+b['height']-15),round(b['x']+b['width']/2),round(b['y']+20))
        page.wait_for_function("document.querySelector('#dialog > section').scrollTop>40")
    else:
        section.evaluate('e=>e.scrollTop=e.scrollHeight')
        assert section.evaluate('e=>e.scrollTop')>40
    expect(dialog.locator('header [data-action=close-dialog]')).to_be_in_viewport()
    expect(dialog.locator('footer [data-action=close-dialog]')).to_be_in_viewport()
    dialog.locator('header [data-action=close-dialog]').click()
    expect(dialog).not_to_be_visible()
    expect(page.locator('html')).not_to_have_class('overlay-scroll-lock')
    # Leave the exact synthetic ledger intact; UI-only interactions make no financial writes.
    assert page.evaluate("JSON.parse(localStorage.getItem('ledge-customer-accounts-v1'))")==state
    assert not errors, errors
    context.close()
    print(f'{engine}: mobile vertical/horizontal scrolling, drawer, filter and dialog passed')

def verify_action_feedback(browser,url,engine):
    context=browser.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
    page=context.new_page()
    page.goto(url)
    page.get_by_role('button',name='بيانات تجريبية فارغة').tap()
    expect(page.get_by_text('تم تجهيز عميل وصنف تجريبيين')).to_be_visible()
    page.locator('.quick-new summary').tap()
    page.get_by_role('button',name='فاتورة مبيعات',exact=True).tap()
    page.locator('select[name=customerId]').select_option('DEMO-1')
    page.locator('#barcode').fill('DEMO-100')
    page.locator('#barcode').press('Enter')
    button=page.locator('[data-action=save-invoice]')
    button.scroll_into_view_if_needed()
    if engine=='chromium':
        cdp=context.new_cdp_session(page)
        press_target=page.get_by_role('button',name='القائمة',exact=True)
        box=press_target.bounding_box()
        assert page.evaluate("(xy)=>document.elementFromPoint(...xy).closest('button')?.getAttribute('data-action')",[box['x']+box['width']/2,box['y']+box['height']/2])=='menu'
        cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':box['x']+box['width']/2,'y':box['y']+box['height']/2}]})
        page.wait_for_function("document.querySelector('.mobile-menu').classList.contains('control-pressed')")
        assert press_target.evaluate("e=>getComputedStyle(e).filter")!='none'
        cdp.send('Input.dispatchTouchEvent',{'type':'touchCancel','touchPoints':[]})
        page.wait_for_function("!document.querySelector('[data-action=save-invoice]').classList.contains('control-pressed')")
    # Hold the actual Web Lock to deterministically exercise busy UI, not fake a save.
    page.evaluate("""async()=>{await new Promise(resolve=>navigator.locks.request('ledge-customer-accounts-v1',()=>new Promise(release=>{window.releaseTestLock=release;resolve()})))}""")
    button.tap()
    assert not button.evaluate("e=>e.classList.contains('control-pressed')")
    expect(button).to_be_disabled()
    expect(button).to_have_attribute('aria-busy','true')
    assert 'جاري التنفيذ' in button.evaluate("e=>getComputedStyle(e,'::after').content")
    button.evaluate("e=>e.click()")
    assert page.evaluate("JSON.parse(localStorage.getItem('ledge-customer-accounts-v1')).invoices.length")==0
    page.evaluate("window.releaseTestLock()")
    expect(page.get_by_role('heading',name='أرشيف الفواتير')).to_be_visible()
    state=page.evaluate("JSON.parse(localStorage.getItem('ledge-customer-accounts-v1'))")
    assert len(state['invoices'])==1 and state['invoices'][0]['total']==12500
    # Dialog submit via click or Enter shares a single operation; close is stable while saving.
    page.locator('.quick-new summary').tap()
    page.get_by_role('button',name='عميل جديد',exact=True).tap()
    dialog=page.locator('#dialog')
    dialog.locator('input[name=id]').fill('PENDING-1')
    dialog.locator('input[name=name]').fill('Synthetic pending')
    page.evaluate("""async()=>{await new Promise(resolve=>navigator.locks.request('ledge-customer-accounts-v1',()=>new Promise(release=>{window.releaseTestLock=release;resolve()})))}""")
    dialog.locator('[data-action=dialog-submit]').tap()
    expect(dialog).to_have_attribute('aria-busy','true')
    expect(dialog.locator('header [data-action=close-dialog]')).to_be_disabled()
    dialog.locator('#dialog-form').evaluate("f=>f.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))")
    page.keyboard.press('Escape')
    expect(dialog).to_be_visible()
    page.evaluate("window.releaseTestLock()")
    expect(dialog).not_to_be_visible()
    state2=page.evaluate("JSON.parse(localStorage.getItem('ledge-customer-accounts-v1'))")
    assert state2['revision']==state['revision']+1 and sum(c['id']=='PENDING-1' for c in state2['customers'])==1
    assert state2['invoices']==state['invoices']
    context.close()
    print(f'{engine}: pressed/busy state, single invoice, single dialog save and stable close passed')


def verify_multi_payment(browser,url,seed,tmp,engine):
    page=browser.new_page(viewport={'width':390,'height':844})
    page.goto(url)
    page.evaluate("""async seed=>{const m=await import('/model.mjs');m.saveInvoice(seed,{id:'INV-MULTI',customerId:'C1',date:'2026-12-01',due:'2026-12-15',taxRate:0,lines:[{productId:seed.products[0].id,qty:1,price:10000,discountRate:0}]});localStorage.setItem('ledge-customer-accounts-v1',JSON.stringify(seed))}""",seed)
    page.goto(url+'#receipts');page.reload()
    page.locator('[data-action=customer-payment]').click()
    page.locator('dialog select[name=customerId]').select_option('C1')
    page.locator('dialog [data-action=dialog-submit]').click()
    expect(page.locator('dialog input[name=amount]')).to_be_visible()
    page.locator('dialog input[name=amount]').fill('120')
    page.locator('dialog input[name=allocation-0]').fill('50')
    page.locator('dialog input[name=allocation-1]').fill('60')
    page.locator('dialog input[name=confirmAdvance]').check()
    page.locator('dialog [data-action=dialog-submit]').click()
    expect(page.locator('dialog')).not_to_be_visible()
    state=page.evaluate("JSON.parse(localStorage.getItem('ledge-customer-accounts-v1'))")
    assert len(state['customerPayments'])==1 and state['customerPayments'][0]['unapplied']==1000
    assert len(state['receipts'])==len(seed['receipts'])
    page.locator('[data-action=advance-allocate]').click()
    page.locator('dialog input[name=allocation-0]').fill('10')
    page.locator('dialog [data-action=dialog-submit]').click()
    expect(page.locator('dialog')).not_to_be_visible()
    state=page.evaluate("JSON.parse(localStorage.getItem('ledge-customer-accounts-v1'))")
    assert len(state['customerPayments'][0]['applications'])==1
    page.locator('[data-action=payment-reverse]').click()
    page.locator('dialog input[name=reason]').fill('Synthetic reversal')
    page.locator('dialog [data-action=dialog-submit]').click()
    expect(page.locator('dialog')).not_to_be_visible()
    state=page.evaluate("JSON.parse(localStorage.getItem('ledge-customer-accounts-v1'))")
    assert state['customerPayments'][0]['reversed']['unapplied']==0
    assert len(state['customerPayments'])==1
    expect(page.locator('[data-action=payment-reverse]')).to_have_count(0)
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
    with page.expect_download() as download:page.locator('#main [data-action=export-all]').click()
    target=Path(tmp)/('multi-payment-'+engine+'.xlsx');download.value.save_as(target)
    complete=load_workbook(target,read_only=True,data_only=True)
    assert 'دفعات العملاء' in complete.sheetnames and 'تخصيصات الدفعات' in complete.sheetnames
    blank=browser.new_page();blank.goto(url)
    with blank.expect_file_chooser() as chooser:blank.locator('header [data-action=open-import]').click()
    chooser.value.set_files(target)
    expect(blank.locator('dialog [data-action=confirm-restore]')).to_be_visible()
    blank.locator('dialog [data-action=confirm-restore]').click()
    expect(blank.locator('dialog')).not_to_be_visible()
    restored=blank.evaluate("JSON.parse(localStorage.getItem('ledge-customer-accounts-v1'))")
    assert restored['customerPayments']==state['customerPayments']
    blank.close();page.close()
    print(f'{engine}: multi-invoice collection, advance allocation, reversal and Excel restoration passed')


def verify_treasury_plans(browser,url,seed,tmp,engine):
    page=browser.new_page(viewport={'width':390,'height':844})
    page.goto(url)
    page.evaluate("seed=>localStorage.setItem('ledge-customer-accounts-v1',JSON.stringify(seed))",seed)
    page.goto(url+'#treasury');page.reload()
    def account(name,kind):
        page.locator('[data-action=treasury-account]').click()
        page.locator('dialog input[name=name]').fill(name)
        page.locator('dialog select[name=kind]').select_option(kind)
        page.locator('dialog input[name=openedOn]').fill('2026-12-01')
        page.locator('dialog input[name=opening]').fill('100')
        page.locator('dialog [data-action=dialog-submit]').click()
        expect(page.locator('dialog')).not_to_be_visible()
    account('Synthetic cash','cash');account('Synthetic bank','bank')
    state=page.evaluate("JSON.parse(localStorage.getItem('ledge-customer-accounts-v1'))")
    cash,bank=[x['id'] for x in state['treasury']['accounts']]
    page.goto(url+'#receipts')
    page.locator('#main [data-action=receipt]').click()
    page.locator('dialog select[name=invoiceId]').select_option('INV-001')
    page.locator('dialog input[name=amount]').fill('10')
    page.locator('dialog select[name=accountId]').select_option(cash)
    page.locator('dialog [data-action=dialog-submit]').click()
    expect(page.locator('dialog')).not_to_be_visible()
    state=page.evaluate("JSON.parse(localStorage.getItem('ledge-customer-accounts-v1'))")
    assert len(state['treasury']['sourceLinks'])==1 and state['treasury']['sourceLinks'][0]['accountId']==cash
    page.goto(url+'#treasury')
    page.locator('[data-action=treasury-transfer]').click()
    page.locator('dialog select[name=fromAccountId]').select_option(cash)
    page.locator('dialog select[name=toAccountId]').select_option(bank)
    page.locator('dialog input[name=amount]').fill('25')
    page.locator('dialog input[name=reason]').fill('Synthetic transfer')
    page.locator('dialog [data-action=dialog-submit]').click()
    expect(page.locator('dialog')).not_to_be_visible()
    page.locator('[data-action=treasury-match]').click()
    page.locator('dialog select[name=movementId]').select_option(index=1)
    page.locator('dialog input[name=statementId]').fill('SYN-STATEMENT-1')
    page.locator('dialog input[name=amount]').fill('25')
    page.locator('dialog input[name=reason]').fill('Synthetic bank match')
    page.locator('dialog [data-action=dialog-submit]').click()
    expect(page.locator('dialog')).not_to_be_visible()
    page.goto(url+'#plans')
    page.locator('[data-action=plan-new]').click()
    page.locator('dialog select[name=invoiceId]').select_option('INV-001')
    due=page.evaluate("async()=>{const m=await import('/model.mjs');return m.datePlus(m.today(),7)}")
    page.locator('dialog textarea[name=installments]').fill(due+' 50')
    page.locator('dialog [data-action=dialog-submit]').click()
    expect(page.locator('dialog')).not_to_be_visible()
    state=page.evaluate("JSON.parse(localStorage.getItem('ledge-customer-accounts-v1'))")
    assert len(state['treasury']['operations'])==1 and len(state['treasury']['reconciliations'])==1
    assert len(state['paymentPlans'])==1 and len(state['receipts'])==len(seed['receipts'])+1
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
    with page.expect_download() as download:page.locator('#main [data-action=export-all]').click()
    target=Path(tmp)/('treasury-plans-'+engine+'.xlsx');download.value.save_as(target)
    complete=load_workbook(target,read_only=True,data_only=True)
    for sheet in ['الخزينة والبنوك','حركات الخزينة','مطابقات البنوك','خطط التحصيل','سجل وعود التحصيل']:assert sheet in complete.sheetnames
    blank=browser.new_page();blank.goto(url)
    with blank.expect_file_chooser() as chooser:blank.locator('header [data-action=open-import]').click()
    chooser.value.set_files(target)
    expect(blank.locator('dialog [data-action=confirm-restore]')).to_be_visible()
    blank.locator('dialog [data-action=confirm-restore]').click()
    expect(blank.locator('dialog')).not_to_be_visible()
    restored=blank.evaluate("JSON.parse(localStorage.getItem('ledge-customer-accounts-v1'))")
    assert restored['treasury']==state['treasury'] and restored['paymentPlans']==state['paymentPlans']
    blank.close();page.close()
    print(f'{engine}: treasury posting, transfer, reconciliation, promise and backup restoration passed')


def verify_credit_admin(browser,url,seed,tmp,engine):
    page=browser.new_page(viewport={'width':390,'height':844})
    page.goto(url)
    page.evaluate("seed=>localStorage.setItem('ledge-customer-accounts-v1',JSON.stringify(seed))",seed)
    page.goto(url+'#administration');page.reload()
    def choose_role(role):
        page.locator('#main [data-action=local-operator]').click()
        page.locator('dialog input[name=id]').fill('synthetic-operator')
        page.locator('dialog select[name=role]').select_option(role)
        page.locator('dialog [data-action=dialog-submit]').click()
        expect(page.locator('dialog')).not_to_be_visible()
    choose_role('viewer')
    expect(page.locator('#main [data-action=period-close]')).to_be_disabled()
    page.goto(url+'#invoice')
    expect(page.locator('#main [data-action=save-invoice]')).to_be_disabled()
    page.goto(url+'#administration');choose_role('owner')
    page.goto(url+'#customers')
    page.locator('#main [data-action=customer][data-id=C1]').click()
    page.locator('dialog input[name=limit]').fill('160')
    page.locator('dialog [data-action=dialog-submit]').click()
    expect(page.locator('dialog')).not_to_be_visible()
    page.goto(url+'#invoice')
    page.locator('select[name=customerId]').select_option('C1')
    page.locator('#barcode').fill('TEST-001');page.locator('#barcode').press('Enter')
    page.locator('#main [data-action=save-invoice]').click()
    expect(page.locator('#notice')).to_contain_text('حد الائتمان')
    state=page.evaluate("JSON.parse(localStorage.getItem('ledge-customer-accounts-v1'))")
    assert len(state['invoices'])==len(seed['invoices'])
    page.goto(url+'#credit')
    page.locator('#main [data-action=credit-adjust]').click()
    page.locator('dialog select[name=customerId]').select_option('C1')
    page.locator('dialog input[name=amount]').fill('5')
    page.locator('dialog input[name=reason]').fill('Synthetic adjustment')
    page.locator('dialog input[name=evidenceRef]').fill('SYN-EVIDENCE')
    page.locator('dialog [data-action=dialog-submit]').click()
    expect(page.locator('dialog')).not_to_be_visible()
    page.locator('#main [data-action=credit-reverse]').click()
    page.locator('dialog input[name=reason]').fill('Synthetic reverse')
    page.locator('dialog [data-action=dialog-submit]').click()
    expect(page.locator('dialog')).not_to_be_visible()
    page.goto(url+'#administration')
    page.locator('#main [data-action=period-close]').click()
    page.locator('dialog [data-action=dialog-submit]').click()
    expect(page.locator('dialog')).not_to_be_visible()
    closed=page.evaluate("JSON.parse(localStorage.getItem('ledge-customer-accounts-v1'))")
    assert len(closed['administration']['closes'])==1 and len(closed['adjustments'])==2
    assert closed['administration']['closes'][0]['actor']['id']=='synthetic-operator'
    page.goto(url+'#receipts')
    page.locator('#main [data-action=receipt]').click()
    page.locator('dialog select[name=invoiceId]').select_option('INV-001')
    page.locator('dialog input[name=amount]').fill('5')
    page.locator('dialog [data-action=dialog-submit]').click()
    expect(page.locator('#notice')).to_contain_text('مغلقة')
    rejected=page.evaluate("JSON.parse(localStorage.getItem('ledge-customer-accounts-v1'))")
    assert rejected==closed
    page.locator('dialog [data-action=close-dialog]').last.click()
    page.goto(url+'#administration')
    with page.expect_download() as download:page.locator('#main [data-action=export-all]').click()
    target=Path(tmp)/('credit-admin-'+engine+'.xlsx');download.value.save_as(target)
    complete=load_workbook(target,read_only=True,data_only=True)
    for sheet in ['سجل تدقيق العمليات','الفترات المغلقة','تسويات العملاء']:assert sheet in complete.sheetnames
    blank=browser.new_page();blank.goto(url)
    with blank.expect_file_chooser() as chooser:blank.locator('header [data-action=open-import]').click()
    chooser.value.set_files(target)
    expect(blank.locator('dialog [data-action=confirm-restore]')).to_be_visible()
    blank.locator('dialog [data-action=confirm-restore]').click()
    expect(blank.locator('dialog')).not_to_be_visible()
    restored=blank.evaluate("JSON.parse(localStorage.getItem('ledge-customer-accounts-v1'))")
    assert restored['administration']==closed['administration'] and restored['adjustments']==closed['adjustments']
    blank.close();page.close()
    print(f'{engine}: local role, credit guard, adjustment reversal, close guard, and full restore passed')


def verify_legacy_workbook(browser,url,seed,tmp):
    page=browser.new_page();page.goto(url)
    legacy=deepcopy(seed);legacy.pop('administration',None);legacy['schema']=1
    raw=page.evaluate("""async state=>{
      const e=await import('/excel.mjs'),asOf='2026-12-23',from='0001-01-01';
      const sheets=e.reportSheets(state,asOf,from,{legacy:true});
      const norm=rows=>{const a=Array.from(rows||[],r=>{const x=Array.from(r||[],v=>v==null?'':v);while(x.length&&x.at(-1)==='')x.pop();return x});while(a.length&&!a.at(-1).length)a.pop();return a};
      const rows=s=>{let a=Array.from({length:s.headerRow-1},(_,i)=>i===0?[s.title]:[]);a.push(s.headers,...s.rows);return a};
      const sha=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))).map(x=>x.toString(16).padStart(2,'0')).join('');
      const snapshot=JSON.stringify(state),parts=[];for(let i=0;i<snapshot.length;i+=12000)parts.push(snapshot.slice(i,i+12000));
      const backup={name:e.backupName,title:'نسخة كاملة للاستعادة · لا تعدّل هذه الورقة',headerRow:3,headers:['المفتاح','القيمة'],rows:[['schema','ledge-full-v1'],['asOf',asOf],['from',from],['sha256',await sha(snapshot)],['sheetsSha256',await sha(JSON.stringify(sheets.map(s=>[s.name,norm(rows(s))])))],...parts.map((p,i)=>['part '+(i+1),p])]};
      return Array.from(e.makeWorkbook([...sheets,backup]));
    }""",legacy)
    target=Path(tmp)/'legacy-original-v1.xlsx';target.write_bytes(bytes(raw))
    assert len(load_workbook(target,read_only=True).sheetnames)==20
    with page.expect_file_chooser() as chooser:page.locator('header [data-action=open-import]').click()
    chooser.value.set_files(target)
    expect(page.locator('dialog [data-action=confirm-restore]')).to_be_visible()
    page.locator('dialog [data-action=confirm-restore]').click()
    expect(page.locator('dialog')).not_to_be_visible()
    restored=page.evaluate("JSON.parse(localStorage.getItem('ledge-customer-accounts-v1'))")
    assert {k:v for k,v in restored.items() if k!='revision'}=={k:v for k,v in {**legacy,'schema':3}.items() if k!='revision'}
    page.close();print('Legacy Excel v1 import preserved all historical records')


def verify_same_origin_upgrade(browser,url,seed,engine):
    context=browser.new_context()
    old=context.new_page();old.goto(url)
    legacy=deepcopy(seed);legacy['schema']=1
    old.evaluate("seed=>localStorage.setItem('ledge-customer-accounts-v1',JSON.stringify(seed))",legacy)
    # Exact prior e0e09657 contract: same origin, same Web Lock, re-read before write,
    # and reject every state whose schema is not 1. Keep this tab alive across upgrade.
    old.evaluate("""()=>{window.legacyWrite=()=>navigator.locks.request('ledge-customer-accounts-v1',async()=>{const live=JSON.parse(localStorage.getItem('ledge-customer-accounts-v1'));if(![1,2].includes(live?.schema))throw Error('صيغة النسخة غير مدعومة');live.administration=null;localStorage.setItem('ledge-customer-accounts-v1',JSON.stringify(live));return true})}""")
    modern=context.new_page();modern.goto(url+'#administration')
    modern.wait_for_function("JSON.parse(localStorage.getItem('ledge-customer-accounts-v1')).schema===3")
    migrated=modern.evaluate("JSON.parse(localStorage.getItem('ledge-customer-accounts-v1'))")
    assert migrated=={**legacy,'schema':3}
    modern.locator('#main [data-action=period-close]').click()
    modern.locator('dialog [data-action=dialog-submit]').click()
    expect(modern.locator('dialog')).not_to_be_visible()
    result=old.evaluate("async()=>{try{await window.legacyWrite();return 'unexpected'}catch(e){return e.message}}")
    assert 'صيغة النسخة غير مدعومة' in result
    after=modern.evaluate("JSON.parse(localStorage.getItem('ledge-customer-accounts-v1'))")
    assert len(after['administration']['closes'])==1
    for k in ['customers','products','invoices','receipts','cheques','returns','adjustments']:assert after[k]==legacy[k]
    context.close();print(f'{engine}: exact older writer fenced, same-origin records and period close preserved')

def verify_customer_item_sales(browser,url,engine):
    context=browser.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
    page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(url)
    page.get_by_role('button',name='بيانات تجريبية فارغة').click()
    expect(page.get_by_text('تم تجهيز عميل وصنف تجريبيين')).to_be_visible()
    page.goto(url+'#customers')
    page.locator('#main [data-action=customer][data-id=DEMO-1]').click()
    page.locator('dialog select[name=customerType]').select_option('branch')
    page.locator('dialog textarea[name=representativeRows]').fill('R1\tمندوب أول\nR2\tمندوب آخر')
    page.locator('dialog [data-action=dialog-submit]').click()
    expect(page.locator('dialog')).not_to_be_visible()
    page.goto(url+'#invoice')
    page.locator('select[name=customerId]').select_option('DEMO-1')
    page.locator('select[name=representativeId]').select_option('R2')
    page.locator('#barcode').fill('DEMO-100');page.locator('#barcode').press('Enter')
    page.locator('#main [data-action=save-invoice]').click()
    expect(page.locator('#workspace-title')).to_have_text('أرشيف الفواتير')
    state=page.evaluate("JSON.parse(localStorage.getItem('ledge-customer-accounts-v1'))")
    assert len(state['invoices'])==1 and state['invoices'][0]['representativeId']=='R2' and state['invoices'][0]['customerType']=='branch'
    page.goto(url+'#customer-item-sales')
    expect(page.locator('tbody')).to_contain_text('مندوب آخر')
    page.locator('[data-item-sales-filter=grain]').select_option('month')
    expect(page.locator('tbody')).to_contain_text(state['invoices'][0]['date'][:7])
    page.locator('[data-item-sales-filter=customerId]').select_option('DEMO-1')
    page.locator('[data-item-sales-filter=representativeId]').select_option('R1')
    expect(page.locator('tbody')).to_contain_text('لا توجد بيانات')
    page.locator('[data-item-sales-filter=representativeId]').select_option('R2')
    expect(page.locator('tbody')).to_contain_text('مندوب آخر')
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    assert not errors, (engine,errors)
    context.close()

def verify_filtered_report_totals(browser,url,tmp,engine):
    # Synthetic storage only. Create exact 100/200 EGP lines, a later 25
    # EGP return and 21 more lines to cross the 20-row page boundary.
    context=browser.new_context(viewport={'width':1440,'height':900},accept_downloads=True)
    page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(url)
    page.evaluate("""async()=>{const m=await import('/model.mjs'),d=m.empty();
      m.saveCustomer(d,{id:'FBR',name:'Filter branch',customerType:'branch',representatives:[{id:'REPX',name:'Rep filter'}]});
      m.saveProduct(d,{id:'FOCUS-A',name:'Filter Alpha',price:2500});
      m.saveProduct(d,{id:'FOCUS-B',name:'Filter Beta',price:20000});
      const lines=[{productId:'FOCUS-A',qty:4,price:2500},{productId:'FOCUS-B',qty:1,price:20000}];
      for(let n=0;n<21;n++){const id='PAGE-'+String(n).padStart(2,'0');m.saveProduct(d,{id,name:id,price:100});lines.push({productId:id,qty:1,price:100})}
      const inv=m.saveInvoice(d,{id:'FILTER-INV',customerId:'FBR',representativeId:'REPX',date:'2026-12-01',due:'2026-12-01',taxRate:0,lines});
      m.addReturn(d,{id:'FILTER-RETURN',invoiceId:inv.id,date:'2026-12-02',lines:[{lineId:inv.lines[0].id,qty:1}]});
      m.addReceipt(d,{id:'FILTER-RECEIPT',invoiceId:inv.id,customerId:'FBR',date:'2026-12-02',amount:5000,method:'نقدي'});
      m.assertState(d);localStorage.setItem('ledge-customer-accounts-v1',JSON.stringify({...d,schema:3}));}""")
    page.reload()
    def set_range():
        page.locator('#from').fill('2026-12-01')
        page.locator('#to').fill('2026-12-31')
    def cards(*values):
        assert page.locator('#main .card strong').all_text_contents()==[f'{v:,.2f} ج.م' for v in values],(engine,page.locator('#main .card strong').all_text_contents(),values)
    def verify_outputs(values,detail_count,tag):
        with page.expect_download() as download:page.locator('#main [data-action=export-page]').click()
        path=Path(tmp)/f'filtered-{engine}-{tag}.xlsx';download.value.save_as(path)
        workbook=load_workbook(path,read_only=True,data_only=True)
        assert [row[1] for row in list(workbook['المؤشرات'].values)[3:3+len(values)]]==list(values)
        sheet=workbook[workbook.sheetnames[1]]
        assert len(list(sheet.values)[3:])==detail_count
        workbook.close()
        page.locator('#main [data-action=print-page]').click()
        cards_print=page.locator('dialog .report-print table').nth(0)
        assert cards_print.locator('tbody tr td:nth-child(2)').all_text_contents()==[str(v) for v in values]
        expect(page.locator('dialog .report-print table').nth(1).locator('tbody tr')).to_have_count(detail_count)
        page.locator('dialog [data-action=close-dialog]').last.click()
    page.goto(url+'#customer-item-sales');set_range()
    cards(321,25,296)
    expect(page.locator('#main tbody tr')).to_have_count(20)
    page.locator('[data-action=next]').click();cards(321,25,296)
    expect(page.locator('#main tbody tr')).to_have_count(4)
    page.locator('#search').fill('FOCUS-A');cards(100,25,75)
    expect(page.locator('#main tbody tr')).to_have_count(2)
    verify_outputs([100,25,75],2,'daily-search')
    page.locator('[data-item-sales-filter=grain]').select_option('month')
    cards(100,25,75);verify_outputs([100,25,75],1,'monthly-search')
    page.locator('#search').fill('FOCUS-')
    page.get_by_role('button',name='فلتر الصنف',exact=True).click()
    page.locator('#filter-all').uncheck()
    page.locator('.filter-option').filter(has_text='Filter Beta').locator('input').check()
    page.get_by_role('button',name='تطبيق',exact=True).click()
    cards(200,0,200);verify_outputs([200,0,200],1,'column-filter')
    page.locator('#search').fill('no-match');cards(0,0,0);verify_outputs([0,0,0],0,'empty')
    page.goto(url+'#reports')
    page.locator('#report-dimension').select_option('byItem');cards(321,25,296,50)
    page.locator('#search').fill('FOCUS-A');cards(100,25,75,0);verify_outputs([100,25,75,0],1,'general-report')
    assert not errors,(engine,errors)
    context.close();print(f'{engine}: report cards, filtered Excel, print, returns, paging and unallocated collection reconciled')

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
        for route in ['dashboard','customers','products','invoice','invoices','receipts','cheques','returns','statement','aging','alerts','movements','reports','customer-item-sales','treasury','plans','credit','administration','settings','imports']:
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
        assert len(complete.sheetnames)==28 and complete['data']['C3'].value==100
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
        verify_mobile_scroll(b,url,db,'chromium')
        verify_action_feedback(b,url,'chromium')
        verify_multi_payment(b,url,db,tmp,'chromium')
        verify_treasury_plans(b,url,db,tmp,'chromium')
        verify_credit_admin(b,url,db,tmp,'chromium')
        verify_legacy_workbook(b,url,db,tmp)
        verify_same_origin_upgrade(b,url,db,'chromium')
        verify_customer_item_sales(b,url,'chromium')
        verify_filtered_report_totals(b,url,tmp,'chromium')
        webkit=p.webkit.launch()
        verify_mobile_scroll(webkit,url,db,'webkit')
        verify_action_feedback(webkit,url,'webkit')
        verify_multi_payment(webkit,url,db,tmp,'webkit')
        verify_treasury_plans(webkit,url,db,tmp,'webkit')
        verify_credit_admin(webkit,url,db,tmp,'webkit')
        verify_same_origin_upgrade(webkit,url,db,'webkit')
        verify_customer_item_sales(webkit,url,'webkit')
        verify_filtered_report_totals(webkit,url,tmp,'webkit')
        webkit.close()
        b.close()
    server.shutdown()
if __name__=='__main__':main()
