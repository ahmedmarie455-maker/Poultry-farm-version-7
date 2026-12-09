(function(){
"use strict";
const KEY="mar3y_demo_seed_v1";
async function seedDemo(){
 if(localStorage.getItem(KEY)==="complete")return;
 if(!window.DB||!window.AuthService||!window.TxService||!window.App)throw new Error("Demo seed prerequisites are missing.");
 DB.settings.farmName="Mar3y Poultry Farm — DEMO";
 DB.settings.currency="EGP";DB.settings.shedCapacityBirds=1500;DB.settings.managementRatePct=25;
 DB.settings.cloudWebhookUrl="";DB.settings.cloudBackupToken="";DB.settings.cloudAutoSync=false;DB.settings.lastCloudSync="";
 if(!DB.users.length){const created=await AuthService.createLocalOwner("Demo Owner","demo","Mar3yDemo2026!");if(!created.ok)throw new Error(created.error||"Could not initialize demo owner.");}
 else{AuthService.currentUser=DB.users[0];localStorage.setItem("mar3y_erp_v7_session",DB.users[0].id);}
 const cashId=(DB.treasuries[0]||{}).id;if(!cashId)throw new Error("Demo cash account is missing.");
 const supplier=TxService.saveParty("supplier",{name:"مورد الأعلاف التجريبي"});
 const partners=[
  {id:"DEMO-P-1",name:"الشريك الأول",phone:"",ownershipPct:null,profitSharePct:null,manualPct:null},
  {id:"DEMO-P-2",name:"الشريك الثاني",phone:"",ownershipPct:null,profitSharePct:null,manualPct:null},
  {id:"DEMO-P-3",name:"الشريك الثالث",phone:"",ownershipPct:null,profitSharePct:null,manualPct:null}
 ];DB.partners=partners;
 [{partnerId:partners[0].id,amount:60000},{partnerId:partners[1].id,amount:30000},{partnerId:partners[2].id,amount:10000}].forEach(p=>TxService.savePartnerTx({date:"2026-09-25",partnerId:p.partnerId,type:"إيداع رأس مال",capitalClass:"opex",amount:p.amount,accountMethod:"نقدي (خزنة)",accountId:cashId,notes:"مساهمة رأس مال تجريبية"}));
 const feed={id:"DEMO-FEED-01",name:"علف نامي تجريبي 25%",category:"أعلاف",unit:"كيلو",unitCost:25,openingQty:0,openingUnitCost:25,warehouseId:"WH-1",minQty:300,qty:0};DB.items=[feed];
 const cycle=TxService.saveCycle({name:"دورة تجريبية — 1,000 كتكوت",breed:"كب (Cobb 500)",startDate:"2026-10-01",endDate:"2026-11-05",plannedBirds:1000,initialCount:1000,chickPrice:20,allocatedRent:0});
 TxService.savePurchase({date:"2026-10-01",supplierId:supplier.id,cycleId:cycle.id,warehouseId:"WH-1",items:[{itemId:feed.id,warehouseId:"WH-1",qty:4500,unitPrice:25}],paid:112500,paymentMethod:"نقدي (خزنة)",accountId:cashId,notes:"شراء علف للدورة التجريبية — 4,500 كجم"});
 const mortalities={2:1,5:1,9:2,12:1,15:1,18:1,21:2,24:1,27:1,30:2,33:1,35:2,36:4};
 const start=new Date("2026-10-01T12:00:00"),raw=Array.from({length:36},(_,i)=>40+140*i/35),scale=3960/raw.reduce((a,b)=>a+b,0);
 for(let day=1;day<=36;day++){const dt=new Date(start);dt.setDate(start.getDate()+day-1);const date=dt.toISOString().slice(0,10),feedKg=Math.round(raw[day-1]*scale*100)/100,std=ProductionEngine.getStandardRow("كب (Cobb 500)",day);TxService.saveDailyLog(cycle.id,{date,mortality:mortalities[day]||0,feedKg,feedItemId:feed.id,warehouseId:"WH-1",avgWeightG:day===36?2400:std.weightG,tempC:day<10?32:26,humidity:60,medicineNotes:day===7?"تحصين تجريبي — نيوكاسل":day===14?"تحصين تجريبي — جمبورو":"",notes:"سجل يومي تجريبي — بيانات غير حقيقية"});}
 [["2026-10-03","أدوية وتحصينات","أدوية وتحصينات الدورة",5000],["2026-10-05","كهرباء وتدفئة (غاز/سولار)","كهرباء وتدفئة",4000],["2026-10-06","نشارة وفرشة","نشارة وفرشة العنبر",2000]].forEach(([date,category,description,amount])=>TxService.saveExpense({date,cycleId:cycle.id,category,description,amount,paymentMethod:"نقدي (خزنة)",accountId:cashId}));
 TxService.saveDailyLabor({date:"2026-10-15",workerName:"عمالة العنبر — تجريبي",cycleId:cycle.id,days:10,dailyRate:300,paymentMethod:"نقدي (خزنة)",accountId:cashId,notes:"تكلفة عمالة تجريبية"});
 TxService.saveSale({date:"2026-11-05",cycleId:cycle.id,customerId:"",birdsCount:980,totalWeightKg:2352,pricePerKg:65,paid:152880,paymentMethod:"نقدي (خزنة)",accountId:cashId,notes:"بيع كامل الطيور المتبقية — بيانات تجريبية"});
 TxService.saveCycle({id:cycle.id,status:"مغلقة",endDate:"2026-11-05"});
 DB.settings.demoMode=true;DB.settings.demoNotice="بيانات تجريبية بالكامل — لا تستخدمها في محاسبة فعلية.";
 if(!StorageEngine.save(DB,{skipCloud:true}))throw new Error("Could not persist demo seed locally.");
 localStorage.setItem(KEY,"complete");App.enterApp();if(window.UI&&UI.toast)UI.toast("تم تحميل الدورة التجريبية بنجاح.","success");
}
const originalInit=App.init.bind(App);
App.init=async function(){await originalInit();if(new URLSearchParams(location.search).get("demo")!=="1")return;try{await seedDemo();}catch(error){console.error("Demo seed failed:",error);const box=document.getElementById("login-error");if(box){box.textContent="تعذر تحميل البيانات التجريبية: "+(error.message||error);box.style.display="flex";}}};
})();