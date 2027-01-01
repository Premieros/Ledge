import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ArrowLeft,ArrowRight,ShoppingBag,MapPin,Clock,Plus,Minus,Check,ChevronRight,X,Flame,Scissors,Package,Truck,CheckCircle2,ReceiptText,Leaf,RotateCcw,Home,ShoppingCart} from 'lucide-react';
import {products,sizes,crusts,extras,stages,money,unitPrice,addItem,updateQty,totals} from './model.js';
import './styles.css';
const asset=name=>import.meta.env.BASE_URL+'assets/'+name;
const ar={
  "Doughline home": "الصفحة الرئيسية",
  "Track order": "تتبع المحاكاة",
  "Bag": "السلة",
  "Menu": "القائمة",
  "FROM OUR OVEN": "من فرننا",
  "Good dough.": "عجينة على أصولها.",
  "Great pizza.": "بيتزا على مزاجك.",
  "Choose your favorite, make it yours, and watch it come together.": "اختار البيتزا اللي بتحبها، وخصصها وشوف كل خطوة.",
  "Build a pizza": "كوّن بيتزتك",
  "Freshly baked burrata and basil pizza": "بيتزا بوراتا وريحان",
  "Oven fresh": "طازجة من الفرن",
  "Our pizzas": "بيتزا من اختيارك",
  "choices": "اختيارات",
  "Filter pizza": "تصفية القائمة",
  "All": "الكل",
  "Classic": "كلاسيك",
  "Vegetarian": "نباتي",
  "Spicy": "حار",
  "Bestseller": "الأكثر طلبًا",
  "From": "يبدأ من",
  "Interactive ordering demo · no real orders": "تجربة طلب تفاعلية فقط · بدون طلبات فعلية",
  "Burrata & basil": "بوراتا وريحان",
  "Woodland mushroom": "بيتزا المشروم",
  "Hot honey salami": "سلامي حار بالعسل",
  "Garden greens": "بيتزا الخضار",
  "San Marzano tomato, creamy burrata, fresh basil.": "طماطم سان مارزانو، جبنة بوراتا كريمية وريحان طازج.",
  "Roasted mushrooms, mozzarella, garlic and thyme.": "مشروم محمص، موزاريلا وثوم وزعتر.",
  "Spicy salami, tomato, mozzarella and a little heat.": "سلامي حار، طماطم، موزاريلا ولمسة حارة.",
  "Roasted zucchini, cherry tomatoes, basil and cheese.": "كوسة مشوية، طماطم كرزية، ريحان وجبنة.",
  "HAND-STRETCHED DOUGH": "عجينة مفرودة يدويًا",
  "Other pizzas": "بيتزا أخرى",
  "MAKE IT YOURS": "على مزاجك",
  "Choose a size": "اختار الحجم",
  "Personal": "صغير",
  "Regular": "وسط",
  "Sharing": "كبير",
  "cm": "سم",
  "Choose your crust": "اختار العجينة",
  "Thin & crisp": "رفيعة ومقرمشة",
  "Cheese-filled": "محشوة جبنة",
  "Extra toppings": "إضافات",
  "Optional": "اختياري",
  "Fresh basil": "ريحان طازج",
  "Extra cheese": "جبنة زيادة",
  "Mushrooms": "مشروم",
  "Chili flakes": "شطة مجروشة",
  "Quantity": "الكمية",
  "Decrease": "تقليل",
  "Increase": "زيادة",
  "Add to bag": "أضف للسلة",
  "Demo order created!": "تم إنشاء طلب تجريبي!",
  "This is a simulation only. Nothing was sent to a restaurant.": "محاكاة فقط، لم يتم إرسال أي طلب إلى مطعم.",
  "DEMO RECEIPT": "إيصال تجريبي",
  "Simulation only": "محاكاة فقط",
  "Pull receipt or click to track": "اسحب الإيصال أو اضغط للتتبع",
  "↓ Pull to track": "↓ اسحب للتتبع",
  "Track my pizza": "تتبع المحاكاة",
  "Back to menu": "عودة للقائمة",
  "DEMO ORDER TRACKING": "تتبع الطلب التجريبي",
  "From oven to door.": "من الفرن لحد بابك.",
  "Simulation finished": "انتهت المحاكاة",
  "Demo in progress": "المحاكاة جارية",
  "Order progress": "تقدم المحاكاة",
  "Bake": "الخبز",
  "Slice": "التقطيع",
  "Pack": "التغليف",
  "Deliver": "التوصيل",
  "Done": "تم",
  "In the oven": "داخل الفرن",
  "Your pizza is getting its golden crust.": "البيتزا بتاخد لونها الذهبي في المحاكاة.",
  "Cut into slices": "تقطيع البيتزا",
  "Eight slices, ready to share.": "8 قطع جاهزة في المحاكاة.",
  "Packed with care": "تم التغليف",
  "Keeping every slice warm.": "تغليف البيتزا في المحاكاة.",
  "On the way": "في طريق التوصيل",
  "Your demo courier is on the final stretch.": "الطريق الافتراضي للتوصيل.",
  "Simulation complete": "اكتملت المحاكاة",
  "The sample order journey is complete.": "رحلة الطلب التجريبية انتهت.",
  "FRESH FROM THE OVEN": "طازجة من الفرن",
  "Illustrative delivery route": "مسار توضيحي للتوصيل",
  "Illustrative route · no live GPS": "مسار توضيحي · بدون GPS حي",
  "Next stage": "المرحلة التالية",
  "Replay tracking": "إعادة المحاكاة",
  "Pause demo": "إيقاف المحاكاة مؤقتًا",
  "Resume demo": "استكمال المحاكاة",
  "Your order": "طلبك التجريبي",
  "Delivery address": "عنوان تجريبي",
  "View receipt": "عرض الإيصال",
  "Accelerated demonstration. No real courier or payment.": "محاكاة مسرعة فقط، بدون مندوب أو دفع حقيقي.",
  "Your bag": "سلتك",
  "Confirm your order": "تأكيد المحاكاة",
  "Close dialog": "إغلاق",
  "Your bag is empty": "سلتك فاضية",
  "Choose a pizza to get started.": "اختار بيتزا عشان تبدأ.",
  "Explore pizzas": "تصفح القائمة",
  "Remove": "حذف",
  "Sample delivery address": "عنوان توصيل تجريبي",
  "Sample address · Cairo": "عنوان افتراضي · القاهرة",
  "Sample address · Alexandria": "عنوان افتراضي · الإسكندرية",
  "Tip the courier": "إكرامية تجريبية",
  "No tip": "بدون إكرامية",
  "Continue to checkout": "مراجعة الطلب",
  "Demo payment": "محاكاة الدفع",
  "No bank account, card, or real charge required.": "بدون حساب بنكي أو بطاقة أو خصم حقيقي.",
  "Delivery to": "توصيل تجريبي إلى",
  "This creates a sample receipt and simulated tracking only.": "ينشئ إيصالًا تجريبيًا ومحاكاة لتتبع الطلب فقط.",
  "Place demo order": "تأكيد الطلب التجريبي",
  "Back to bag": "عودة للسلة",
  "Subtotal": "إجمالي الأصناف",
  "Delivery": "التوصيل التجريبي",
  "Tip": "الإكرامية التجريبية",
  "Total": "الإجمالي",
  "seconds": "ث",
  "Cairo, Egypt": "القاهرة، مصر",
  "Sample location": "مكان تجريبي",
  "Simulation · no live ETA": "محاكاة · بدون موعد فعلي",
  "Independent demo": "نسخة تجريبية مستقلة",
  "All orders, prices, delivery and tracking are fictional. No real payment or submission.": "جميع الطلبات والأسعار والتوصيل والتتبع افتراضية، ولا يتم دفع أو إرسال أي طلب."
};
const translate=(lang, key)=>lang==='ar'?(ar[key]??key):key;
const iconMap=[Flame,Scissors,Package,Truck,CheckCircle2];
const stageLabel=['Bake','Slice','Pack','Deliver','Done'];
function Brand(){return <span className="brand"><span className="brandmark"><i/><i/><i/></span>doughline<span className="branddot">.</span></span>}
function Button({children,onClick,disabled=false,kind='primary',type='button',...props}){return <button className={'btn '+kind} onClick={onClick} disabled={disabled} type={type} {...props}>{children}</button>}
function Qty({value,onChange,min=1,label='Quantity',t=x=>x}){return <div className="qty" aria-label={t(label)}><button aria-label={t('Decrease')+' '+t(label)} onClick={()=>onChange(-1)} disabled={value<=min&&min!==0}><Minus size={16}/></button><strong aria-live="polite">{value}</strong><button aria-label={t('Increase')+' '+t(label)} onClick={()=>onChange(1)}><Plus size={16}/></button></div>}
function Pizza({product,scale=1,selected=[],slice=false,stage=false,t=x=>x}){return <div className={'pizza-wrap '+(stage?'stage-pizza':'')} style={{'--pizza-scale':scale}}><div className="pizza-inner" key={product.id}><img className="pizza-img" src={asset(product.image)} alt={t(product.name)}/>{selected.map((id,i)=><div className={'topping '+id} key={id} style={{'--piece-i':i}} aria-hidden="true">{Array.from({length:3},(_,j)=><span key={j} style={{'--j':j}}/>)}</div>)}{slice&&<div className="slice-lines" aria-hidden="true">{[0,45,90,135].map((a,i)=><i key={a} style={{'--angle':a+'deg','--cut':i}}/>)}</div>}</div></div>}
function App(){
 const [lang,setLang]=useState('ar'); const t=k=>translate(lang,k); const cash=n=>lang==='ar'? n.toLocaleString('en-EG')+' ج.م':money(n);
 useEffect(()=>{document.documentElement.lang=lang;document.documentElement.dir=lang==='ar'?'rtl':'ltr';},[lang]);
 const [page,setPage]=useState('menu'),[category,setCategory]=useState('All'),[product,setProduct]=useState(products[0]),[size,setSize]=useState('M'),[crust,setCrust]=useState('classic'),[extra,setExtra]=useState([]),[qty,setQty]=useState(1),[cart,setCart]=useState([]),[tip,setTip]=useState(0),[sheet,setSheet]=useState(null),[order,setOrder]=useState(null),[stage,setStage]=useState(0),[remaining,setRemaining]=useState(stages[0].seconds),[paused,setPaused]=useState(false);
 const [delivery,setDelivery]=useState('Sample address · Cairo');const [toast,setToast]=useState('');const [pull,setPull]=useState(0);const pullStart=useRef(null);
 const lastFocus=useRef(null),dialogRef=useRef(null),headingRef=useRef(null),isFirst=useRef(true);
 const count=cart.reduce((n,i)=>n+i.qty,0),cartTotal=totals(cart,tip),price=unitPrice(product,size,crust,extra)*qty;
 const go=(next)=>{setPage(next);window.scrollTo({top:0,behavior:'instant'});};
 const open=(p)=>{setProduct(p);setSize('M');setCrust('classic');setExtra([]);setQty(1);go('product');};
 const showSheet=s=>{lastFocus.current=document.activeElement;setSheet(s)};
 const closeSheet=()=>setSheet(null);
 useEffect(()=>{if(isFirst.current){isFirst.current=false;return;} headingRef.current?.focus({preventScroll:true});},[page]);
 useEffect(()=>{if(!sheet){lastFocus.current?.focus();return;} const previous=document.body.style.overflow;document.body.style.overflow='hidden';dialogRef.current?.querySelector('button')?.focus();const handle=e=>{if(e.key==='Escape')closeSheet();if(e.key==='Tab'){const fs=Array.from(dialogRef.current?.querySelectorAll('button:not(:disabled),input,select,[href]')||[]);if(fs.length&&e.shiftKey&&document.activeElement===fs[0]){e.preventDefault();fs.at(-1).focus()}else if(fs.length&&!e.shiftKey&&document.activeElement===fs.at(-1)){e.preventDefault();fs[0].focus();}}};document.addEventListener('keydown',handle);return()=>{document.body.style.overflow=previous;document.removeEventListener('keydown',handle)}},[sheet]);
 useEffect(()=>{if(!toast)return;const id=setTimeout(()=>setToast(''),2300);return()=>clearTimeout(id)},[toast]);
 useEffect(()=>{if(page!=='tracking'||paused||stage===4)return;const id=setTimeout(()=>{if(remaining>1)setRemaining(r=>r-1);else{setStage(s=>s+1);setRemaining(stages[stage+1].seconds);}},1000);return()=>clearTimeout(id)},[page,paused,stage,remaining]);
 function confirm(){if(!cart.length)return;const newOrder={id:'DL-'+String(Date.now()).slice(-5),items:cart,totals:cartTotal,delivery,created:new Date().toLocaleTimeString('en-EG',{hour:'2-digit',minute:'2-digit'})};setOrder(newOrder);setCart([]);setTip(0);setSheet(null);setStage(0);setRemaining(stages[0].seconds);setPaused(false);go('receipt');}
 function add(){setCart(c=>addItem(c,{product,size,crust,extras:extra,qty}));setToast(lang==='ar'?'تمت إضافة '+qty+' إلى السلة':qty+' pizza'+(qty>1?'s':'')+' added to your bag');showSheet('cart');}
 function jumpStage(s){const n=Math.max(0,Math.min(4,s));setStage(n);setRemaining(stages[n].seconds);}
 const selectedProduct=order?.items[0]?.product||product;
 return <><header className="header"><div className="header-inner"><button className="brand-button" onClick={()=>go('menu')} aria-label={t("Doughline home")}><Brand/></button><div className="header-actions"><button className="language-toggle" onClick={()=>setLang(v=>v==='ar'?'en':'ar')} aria-label={lang==='ar'?'Switch to English':'التبديل للعربية'}>{lang==='ar'?'EN':'عربي'}</button>{order&&<button className="track-link" onClick={()=>go('tracking')}><Truck size={19}/><span>{t("Track order")}</span></button>}<button className="bag-button" onClick={()=>showSheet('cart')} aria-label={lang==='ar'?'فتح السلة، '+count+' صنف':'Open bag, '+count+' items'}><ShoppingBag size={21}/>{count>0&&<span className="bag-count">{count}</span>}<span className="bag-label">{t("Bag")}</span></button></div></div><div className="demo-banner" role="note"><strong>{t('Independent demo')}</strong><span>{t('All orders, prices, delivery and tracking are fictional. No real payment or submission.')}</span></div></header>
 <main className={'main page-'+page} key={page}>
 {page==='menu'&&<><div className="location-row"><div><MapPin size={17}/><span>{t("Sample location")} <strong>{t("Cairo, Egypt")}</strong></span></div><span className="eta"><Clock size={15}/> {t("Simulation · no live ETA")}</span></div><section className="menu-hero"><div className="hero-copy"><p className="eyebrow"><span/> {t("FROM OUR OVEN")}</p><h1 ref={headingRef} tabIndex="-1">{t("Good dough.")}<br/>{t("Great pizza.")}</h1><p>{t("Choose your favorite, make it yours, and watch it come together.")}</p><Button onClick={()=>open(products[0])}>{t("Build a pizza")} <ArrowRight size={18}/></Button></div><div className="hero-art"><div className="hero-disc"/><div className="dough-build" aria-hidden="true"><div className="dough-base"/><div className="dough-sauce"/><div className="dough-cheese">{Array.from({length:9},(_,i)=><i key={i} style={{"--i":i,"--top":(13+i%3*29)+"%","--left":(13+Math.floor(i/3)*29)+"%"}}/>)}</div></div><img src={asset('burrata.webp')} alt={t("Freshly baked burrata and basil pizza")}/><div className="hero-tag"><Flame size={16}/> {t("Oven fresh")}</div></div></section>
 <section className="menu-section"><div className="section-heading"><h2>{t("Our pizzas")}</h2><span>{products.filter(p=>category==='All'||p.category===category).length} {t('choices')}</span></div><div className="filters" aria-label={t("Filter pizza")}>{['All','Classic','Vegetarian','Spicy'].map(c=><button key={c} className={category===c?'active':''} onClick={()=>setCategory(c)} aria-pressed={category===c}>{c==='Vegetarian'&&<Leaf size={14}/>} {c==='Spicy'&&<Flame size={14}/>} {t(c)}</button>)}</div><div className="menu-grid">{products.filter(p=>category==='All'||p.category===category).map(p=><button key={p.id} className="product-card" onClick={()=>open(p)}><div className={'card-photo '+p.id}>{p.badge&&<span className="bestseller">{t(p.badge)}</span>}<img src={asset(p.image)} alt=""/></div><div className="card-info"><h3>{t(p.name)}</h3><p>{t(p.description)}</p><div className="card-bottom"><div><small>{t("From")}</small><strong>{cash(p.price)}</strong></div><span className="add-circle"><Plus size={20}/></span></div></div></button>)}</div></section><footer className="menu-footer"><Brand/><span>{t("Interactive ordering demo · no real orders")}</span></footer></>}
 {page==='product'&&<><div className="back-row"><button className="text-button" onClick={()=>go('menu')}><ArrowLeft size={18}/> {t("Menu")}</button><span className="eta"><Clock size={16}/> {t("Simulation · no live ETA")}</span></div><div className="product-layout"><section className="product-visual"><div className="photo-caption"><span className="desktop-visual-name">{t("HAND-STRETCHED DOUGH")}</span><span className="mobile-visual-name" aria-hidden="true">{t(product.name)}</span><span>{sizes.find(s=>s.id===size).cm} {t('cm')}</span></div><div className="visual-stage"><div className="visual-ring"/><Pizza t={t} product={product} scale={sizes.find(s=>s.id===size).scale} selected={extra}/></div><div className="product-switcher" aria-label={t("Other pizzas")}>{products.map(p=><button key={p.id} onClick={()=>open(p)} aria-label={t(p.name)} aria-pressed={p.id===product.id} className={p.id===product.id?'selected':''}><img src={asset(p.image)} alt=""/></button>)}</div></section><section className="customize"><div className="product-title"><div><p className="eyebrow">{t("MAKE IT YOURS")}</p><h1 ref={headingRef} tabIndex="-1">{t(product.name)}</h1></div><strong>{cash(unitPrice(product,size,crust,extra))}</strong></div><p className="description">{t(product.description)}</p>
 <div className="option-section"><h2>{t("Choose a size")}</h2><div className="size-grid">{sizes.map(s=><button key={s.id} aria-pressed={size===s.id} className={'size-option '+(size===s.id?'selected':'')} onClick={()=>setSize(s.id)}><strong>{t(s.name)}</strong><span>{s.cm} {t('cm')}</span>{size===s.id&&<Check className="select-check" size={15}/>}</button>)}</div></div>
 <div className="option-section"><h2>{t("Choose your crust")}</h2><div className="crusts">{crusts.map(c=><button key={c.id} onClick={()=>setCrust(c.id)} aria-pressed={crust===c.id} className={crust===c.id?'selected':''}>{t(c.name)}{c.price>0&&<small>+{c.price}</small>}</button>)}</div></div>
 <div className="option-section"><div className="section-heading"><h2>{t("Extra toppings")}</h2><span>{t("Optional")}</span></div><div className="extras-grid">{extras.map(e=><button key={e.id} aria-pressed={extra.includes(e.id)} onClick={()=>setExtra(v=>v.includes(e.id)?v.filter(x=>x!==e.id):[...v,e.id])} className={'extra '+(extra.includes(e.id)?'selected':'')}><span className="extra-icon">{e.icon}</span><span><strong>{t(e.name)}</strong><small>+ {cash(e.price)}</small></span><span className="extra-check">{extra.includes(e.id)?<Check size={14}/>:<Plus size={14}/>}</span></button>)}</div></div>
 <div className="product-cta"><Qty t={t} value={qty} onChange={d=>setQty(q=>Math.max(1,q+d))}/><Button onClick={add}>{t("Add to bag")} <strong>{cash(price)}</strong></Button></div></section></div></>}
 {page==='receipt'&&order&&<section className="receipt-page"><div className="confirmed"><div className="success-icon"><Check size={38}/></div><h1 ref={headingRef} tabIndex="-1">{t("Demo order created!")}</h1><p>{t("This is a simulation only. Nothing was sent to a restaurant.")}</p></div><div className="receipt-slot"><div className="slot-line"/><article className="receipt-paper" style={{"--pull":pull+"px"}}><div className="receipt-header"><Brand/><ReceiptText size={20}/></div><p className="receipt-meta">{t("DEMO RECEIPT")} <span>{order.id}</span></p><div className="receipt-dashed"/>{order.items.map(i=><div className="receipt-item" key={i.key}><span>{i.qty} × {t(i.product.name)}<small>{i.size} · {t(crusts.find(c=>c.id===i.crust)?.name)}{i.extras.length?' · '+i.extras.map(id=>t(extras.find(e=>e.id===id)?.name)).join(', '):''}</small></span><strong>{cash(unitPrice(i.product,i.size,i.crust,i.extras)*i.qty)}</strong></div>)}<div className="receipt-dashed"/><Summary t={t} cash={cash} value={order.totals}/><div className="receipt-dashed"/><div className="receipt-meta">{t("Simulation only")} <span>{order.created}</span></div><div className="receipt-bars" aria-hidden="true"/><button className="receipt-pull" onPointerDown={e=>{pullStart.current=e.clientY;e.currentTarget.setPointerCapture(e.pointerId)}} onPointerMove={e=>{if(pullStart.current!==null)setPull(Math.max(0,Math.min(90,e.clientY-pullStart.current)))}} onPointerUp={e=>{if(pullStart.current!==null&&e.clientY-pullStart.current>45)go("tracking");pullStart.current=null;setPull(0)}} onPointerCancel={()=>{pullStart.current=null;setPull(0)}} onClick={()=>go("tracking")} aria-label={t("Pull receipt or click to track")}>{t("↓ Pull to track")}</button></article></div><Button onClick={()=>go('tracking')}>{t("Track my pizza")} <ArrowRight size={19}/></Button><button className="text-button center" onClick={()=>go('menu')}>{t("Back to menu")}</button></section>}
 {page==='tracking'&&order&&<section className="tracking-page"><div className="back-row"><button className="text-button" onClick={()=>go('menu')}><ArrowLeft size={18}/> {t("Menu")}</button><span className="order-id">{order.id}</span></div><div className="tracking-title"><div><p className="eyebrow">{t("DEMO ORDER TRACKING")}</p><h1 ref={headingRef} tabIndex="-1">{t("From oven to door.")}</h1></div><span className="status-pill"><i/>{t(stage===4?'Simulation finished':'Demo in progress')}</span></div><div className="track-layout"><div className="track-card"><div className="track-progress" aria-label={t("Order progress")}>{stageLabel.map((label,i)=>{const Ic=iconMap[i];return <div key={label} className={'step '+(i===stage?'current':i<stage?'complete':'')}><div className="step-icon">{i<stage?<Check size={20}/>:<Ic size={21}/>}</div><span>{t(label)}</span></div>})}</div><div className={'track-animation stage-'+stages[stage].id+(paused?' paused':'')} key={stage}><div className="track-stage-visual">{stage<2&&<><div className="oven-ring"/><Pizza t={t} product={selectedProduct} scale={.92} selected={order.items[0].extras} slice={stage===1} stage={stage===0}/></>}{stage===2&&<div className="package-art"><div className="package-base"><Pizza t={t} product={selectedProduct} scale={.8}/></div><div className="box-lid"><Brand/><span>{t("FRESH FROM THE OVEN")}</span></div></div>}{stage===3&&<div className="route-art"><svg viewBox="0 0 320 180" aria-label={t("Illustrative delivery route")}><defs><pattern id="streets" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M 40 0 L 0 0 0 40" fill="none" stroke="#dce5dd" strokeWidth="2"/></pattern></defs><rect width="320" height="180" rx="18" fill="url(#streets)"/><path d="M48 130 H110 Q125 130 125 113 V74 Q125 60 140 60 H220 V30 H276" stroke="#bed4c9" strokeWidth="9" strokeLinecap="round" fill="none"/><path className="route-line" d="M48 130 H110 Q125 130 125 113 V74 Q125 60 140 60 H220 V30 H276" stroke="#167366" strokeWidth="5" strokeLinecap="round" fill="none" pathLength="100"/><circle cx="48" cy="130" r="9" fill="#167366" stroke="white" strokeWidth="4"/><circle cx="276" cy="30" r="12" fill="#f9f9f3" stroke="#167366" strokeWidth="4"/></svg><div className="courier-icon"><Truck size={24}/></div><span className="route-caption">{t("Illustrative route · no live GPS")}</span></div>}{stage===4&&<div className="delivered-art"><CheckCircle2 size={94}/></div>}</div><div className="stage-copy"><h2>{t(stage===4?'Simulation complete':stages[stage].title)}</h2><p>{t(stage===4?'The sample order journey is complete.':stages[stage].description)}</p>{stage<4&&<div className="stage-time"><span>{remaining}{lang==='ar'?'ث':'s'}</span><div className="timer-bar"><div style={{width:(1-remaining/stages[stage].seconds)*100+'%'}}/></div></div>}</div></div><div className="demo-controls"><button className="text-button" onClick={()=>setPaused(p=>!p)} disabled={stage===4}>{t(paused?'Resume demo':'Pause demo')}</button><button className="text-button" onClick={()=>jumpStage(stage+1)} disabled={stage===4}>{t("Next stage")} <ChevronRight size={18}/></button><button className="icon-button" onClick={()=>{jumpStage(0);setPaused(false)}} aria-label={t("Replay tracking")}><RotateCcw size={18}/></button></div></div><aside className="order-summary"><h2>{t("Your order")}</h2>{order.items.map(i=><div className="mini-item" key={i.key}><img src={asset(i.product.image)} alt=""/><div><strong>{t(i.product.name)}</strong><small>{i.qty} × {i.size} · {t(crusts.find(c=>c.id===i.crust)?.name)}</small></div></div>)}<div className="address"><MapPin size={20}/><div><strong>{t("Delivery address")}</strong><small>{t(order.delivery)}</small></div></div><Summary t={t} cash={cash} value={order.totals}/><button className="text-button" onClick={()=>go('receipt')}><ReceiptText size={18}/> {t("View receipt")}</button></aside></div><Button kind="secondary" onClick={()=>go('menu')}><Home size={18}/> {t("Back to menu")}</Button><p className="demo-note">{t("Accelerated demonstration. No real courier or payment.")}</p></section>}
 </main>
 {page==='menu'&&count>0&&<div className="floating-bag"><Button onClick={()=>showSheet('cart')}><ShoppingBag size={18}/> {lang==='ar'?'عرض السلة':'View bag'} ({count}) <strong>{cash(cartTotal.total)}</strong></Button></div>}
 {sheet&&<div className="modal-backdrop" onClick={closeSheet}><section ref={dialogRef} className="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" onClick={e=>e.stopPropagation()}><div className="sheet-handle"/><div className="sheet-heading"><h2 id="sheet-title">{t(sheet==='cart'?'Your bag':'Confirm your order')}</h2><button className="icon-button" onClick={closeSheet} aria-label={t("Close dialog")}><X size={22}/></button></div>{sheet==='cart'?cart.length===0?<div className="empty"><ShoppingBag size={44}/><h3>{t("Your bag is empty")}</h3><p>{t("Choose a pizza to get started.")}</p><Button onClick={()=>{closeSheet();go('menu')}}>{t("Explore pizzas")} <ArrowRight size={18}/></Button></div>:<><div className="sheet-scroll"><div className="cart-items">{cart.map(i=><div className="cart-item" key={i.key}><img src={asset(i.product.image)} alt=""/><div className="cart-info"><h3>{t(i.product.name)}</h3><p>{i.size} · {t(crusts.find(c=>c.id===i.crust)?.name)}{i.extras.length?' · '+i.extras.map(id=>t(extras.find(e=>e.id===id)?.name)).join(', '):''}</p><strong>{cash(unitPrice(i.product,i.size,i.crust,i.extras)*i.qty)}</strong><div className="cart-item-actions"><Qty t={t} value={i.qty} min={0} label={t(i.product.name)+' '+t('Quantity')} onChange={by=>setCart(v=>updateQty(v,i.key,by))}/><button className="text-button remove" onClick={()=>setCart(c=>c.filter(x=>x.key!==i.key))}>{t("Remove")}</button></div></div></div>)}</div><div className="address"><MapPin size={20}/><div><strong>{t("Delivery address")}</strong><select aria-label={t("Sample delivery address")} value={delivery} onChange={e=>setDelivery(e.target.value)}><option value="Sample address · Cairo">{t('Sample address · Cairo')}</option><option value="Sample address · Alexandria">{t('Sample address · Alexandria')}</option></select></div></div><div className="tip"><h3>{t("Tip the courier")} <small>{t("Optional")}</small></h3><div className="filters">{[0,10,20,30].map(amount=><button key={amount} className={tip===amount?'active':''} onClick={()=>setTip(amount)} aria-pressed={tip===amount}>{amount===0?t('No tip'):cash(amount)}</button>)}</div></div><Summary t={t} cash={cash} value={cartTotal}/></div><div className="sheet-footer"><Button onClick={()=>setSheet('checkout')}>{t("Continue to checkout")} <ArrowRight size={19}/></Button></div></>:<><div className="sheet-scroll"><div className="demo-payment"><div className="payment-icon"><CheckCircle2 size={28}/></div><div><h3>{t("Demo payment")}</h3><p>{t("No bank account, card, or real charge required.")}</p></div></div><div className="address"><MapPin size={20}/><div><strong>{t("Delivery to")}</strong><small>{t(delivery)}</small></div></div><Summary t={t} cash={cash} value={cartTotal}/><p className="demo-note">{t("This creates a sample receipt and simulated tracking only.")}</p></div><div className="sheet-footer"><Button onClick={confirm} disabled={!cart.length}>{t("Place demo order")} <strong>{cash(cartTotal.total)}</strong></Button><button className="text-button center" onClick={()=>setSheet('cart')}><ArrowLeft size={16}/> {t("Back to bag")}</button></div></>}</section></div>}
 <div className="toast" role="status" aria-live="polite">{toast&&<span><CheckCircle2 size={18}/>{toast}</span>}</div>
 </>;
}
function Summary({value,t=x=>x,cash=money}){return <div className="summary"><div><span>{t("Subtotal")}</span><strong>{cash(value.subtotal)}</strong></div><div><span>{t("Delivery")}</span><strong>{cash(value.delivery)}</strong></div><div><span>{t("Tip")}</span><strong>{cash(value.tip)}</strong></div><div className="summary-total"><span>{t("Total")}</span><strong>{cash(value.total)}</strong></div></div>}
createRoot(document.getElementById('root')).render(<App/>);
