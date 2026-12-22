import assert from 'node:assert/strict'
import fs from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'
const src = fs.readFileSync(new URL('./Zheabraa-Widget.js',import.meta.url),'utf8')
const body=src.replace(/await main\(\);\s*$/,'')
const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor

// Widget runtime test double verifies rendering logic and network/Keychain behavior,
// not physical Apple layout/rendering.
class View {
  constructor(){this.texts=[];this.children=[]}
  addText(x){const t={value:x,centerAlignText(){}};this.texts.push(t);return t}
  addStack(){const child=new View();this.children.push(child);return child}
  addSpacer(){} layoutHorizontally(){} layoutVertically(){} centerAlignContent(){} setPadding(){}
  get allTexts(){return [...this.texts.map(t=>t.value),...this.children.flatMap(c=>c.allTexts)]}
}
class Color{constructor(hex){assert.match(hex,/^#[\da-f]{6}$/i)}}
class Size{constructor(w,h){assert.ok(w>=0&&h>=0)}}
const Font={boldSystemFont:n=>n,semiboldSystemFont:n=>n,systemFont:n=>n}
const mocks={ListWidget:View,Color,Size,Font}
const names=Object.keys(mocks), vals=Object.values(mocks)
const lib=await new AsyncFunction(...names,body+'\nreturn {summary,render,statusWidget,mockSummary,FAMILIES,localMonth,rupiah,compact,walletBalance,singleWalletBalance};')(...vals)
const calcPath=process.argv[2]
const calc=calcPath?await import(pathToFileURL(path.resolve(calcPath)).href):await new AsyncFunction(body+'\nreturn {freeLeft,monthLeftTotal,totalInflow,totalAllocated,safeDailySpend,categoryLeft,goalSaved,walletBalance,singleWalletBalance};')()
const date=new Date(2026,11,21),monthId='2026-12'
const month={
 id:monthId, carryOver:500000,
 categories:[
 {id:'eat',name:'Makan',budgetAmount:1000000,goalAmount:0,savedAmount:0,color:'#00AA99'},
 {id:'goal',name:'Dana darurat',budgetAmount:300000,goalAmount:2000000,savedAmount:700000,color:'#334455'},
 {id:'transport',name:'Transport',budgetAmount:250000,goalAmount:0,savedAmount:0}
 ],
 transactions:[
 {id:'i',type:'income',amount:3000000,categoryId:null},
 {id:'exp',type:'expense',amount:400000,categoryId:'eat'},
 {id:'ref',type:'refund',amount:100000,categoryId:'eat'},
 {id:'free',type:'expense',amount:200000,categoryId:null},
 {id:'freeref',type:'refund',amount:50000,categoryId:null},
 {id:'deposit',type:'expense',amount:200000,categoryId:'goal',goalType:'deposit'},
 {id:'withdraw',type:'expense',amount:100000,categoryId:'goal',goalType:'withdraw',fromSavedAmount:40000},
 {id:'over',type:'expense',amount:300000,categoryId:'transport'},
 {id:'transfer',type:'transfer',amount:800000,categoryId:null},
 {id:'recur-paid-2026-12-05',type:'expense',amount:30000,categoryId:null,recurringTemplateId:'paid'}
 ]
}
const templates=[{id:'paid',type:'bill',active:true,dayOfMonth:5,amount:30000,categoryId:null},
 {id:'future',type:'bill',active:true,dayOfMonth:25,amount:220000,categoryId:null},
 {id:'skip',type:'bill',active:true,dayOfMonth:25,amount:100000,categoryId:null,skipMonths:[monthId]}]
const data={month,templates}
const result=lib.summary(data,monthId,date)
assert.equal(result.free,calc.freeLeft(month))
assert.equal(result.total,calc.monthLeftTotal(month))
assert.equal(result.inflow,calc.totalInflow(month))
assert.equal(result.allocated,calc.totalAllocated(month))
assert.deepEqual(result.daily,calc.safeDailySpend(month,templates,date))
assert.equal(result.pockets[0].amount,calc.categoryLeft(month.categories[0],month.transactions))
assert.equal(result.pockets[1].amount,calc.goalSaved(month.categories[1],month.transactions).saved)
assert.equal(result.pockets[2].status,'over')
assert.equal(result.spent,780000)
assert.equal(result.daily.plannedBills,220000)
assert.equal(result.free,1610000)
assert.equal(result.total,3260000)
const wallet={id:'w1',openingBalance:0}
const transactions=[
 {type:'income',amount:100000,walletId:'w1'},
 {type:'expense',amount:3000,walletId:'w1'},
 {type:'expense',amount:4000,walletId:'w1',categoryId:'goal',goalType:'deposit'},
 {type:'expense',amount:7000,walletId:'w1',categoryId:'goal',goalType:'withdraw',fromSavedAmount:4000}
]
const months={[monthId]:{transactions}}
assert.equal(lib.walletBalance(wallet,transactions),97000)
assert.equal(lib.walletBalance(wallet,transactions),calc.walletBalance(wallet,transactions))
assert.equal(lib.singleWalletBalance(wallet,months),97000)
assert.equal(lib.singleWalletBalance(wallet,months),calc.singleWalletBalance(wallet,months))
const rolled={id:monthId,carryOver:90000,categories:[{id:'goal',name:'Tabungan',goalAmount:50000,savedAmount:0,virtualSavedAmount:0,budgetAmount:7000}],transactions:[{id:'release',type:'expense',amount:7000,categoryId:'goal',goalType:'withdraw',fromSavedAmount:0,fromVirtualSavedAmount:7000}]}
const rolledSummary=lib.summary({month:rolled,templates:[]},monthId,date)
assert.equal(rolledSummary.free,90000)
assert.equal(rolledSummary.free,calc.freeLeft(rolled))
assert.equal(rolledSummary.spent,0)
const savingOverspend={
  id:monthId, carryOver:0,
  categories:[{id:'goal',name:'Tabungan',goalAmount:50000,savedAmount:10000,virtualSavedAmount:5000,budgetAmount:7000}],
  transactions:[
    {id:'inc',type:'income',amount:100000,categoryId:null},
    {id:'ov',type:'expense',amount:12000,categoryId:'goal'}
  ]
}
const ovSummary=lib.summary({month:savingOverspend,templates:[]},monthId,date)
assert.equal(ovSummary.total,calc.monthLeftTotal(savingOverspend))
assert.equal(ovSummary.total,98000)
const savingRefund={
  id:monthId, carryOver:0,
  categories:[{id:'goal',name:'Tabungan',goalAmount:50000,savedAmount:10000,virtualSavedAmount:5000,budgetAmount:7000}],
  transactions:[
    {id:'inc',type:'income',amount:100000,categoryId:null},
    {id:'rf',type:'refund',amount:3000,categoryId:'goal'}
  ]
}
const rfSummary=lib.summary({month:savingRefund,templates:[]},monthId,date)
assert.equal(rfSummary.total,calc.monthLeftTotal(savingRefund))
assert.equal(rfSummary.total,113000)
assert.equal(lib.summary({month:null,templates:[]},monthId,date),null)
assert.throws(()=>lib.summary({month:{...month,id:'2025-12'},templates},monthId,date))
assert.throws(()=>lib.summary({month:{...month,carryOver:'NaN'},templates},monthId,date))
assert.equal(lib.rupiah(-1234567),'-Rp 1.234.567')
for (const family of lib.FAMILIES) {
  const w=lib.render(result,family,{lockShow:true})
  assert.ok(w.allTexts.length>=1)
  assert.equal(w.url,'https://zheabraa.vercel.app/')
  const demo=lib.render(lib.mockSummary(),family,{demo:true})
  assert.match(demo.allTexts.join(' '),/demo/i)
  assert.ok(lib.statusWidget(family,'Koneksi gagal').allTexts.length)
  if(family.startsWith('accessory')){
    const privateView=lib.render(result,family,{lockShow:false})
    assert.doesNotMatch(privateView.allTexts.join(' '),/Rp/)
  }
}
let calls=0
const liveMonth=lib.localMonth()
class Req{
  constructor(url){this.url=url}
  async loadString(){
    calls++
    assert.equal(this.method,'POST')
    assert.equal(this.headers.apikey,'sb_publishable_test')
    assert.match(this.url,/zheabraa_widget_read$/)
    assert.equal(JSON.parse(this.body).p_month,liveMonth)
    this.response={statusCode:200}
    return JSON.stringify({month:{...month,id:liveMonth},templates:[]})
  }
}
async function simulate(family,settings,request=Req){
  let widget,completed=false
  const scope={...mocks,Request:request,config:{runsInWidget:true,widgetFamily:family},
   Keychain:{contains:()=>!!settings,get:()=>JSON.stringify(settings)},
   Script:{setWidget(w){widget=w},complete(){completed=true}}}
  await new AsyncFunction(...Object.keys(scope),src)(...Object.values(scope))
  assert.ok(completed&&widget)
  return widget
}
const settings={token:'a'.repeat(64),key:'sb_publishable_test',url:'https://test.supabase.co',expiresAt:'2099-01-01T00:00:00Z',lockShow:true}
for(const f of lib.FAMILIES)await simulate(f,settings)
assert.equal(calls,6)
await simulate('accessoryRectangular',{...settings,lockShow:false});assert.equal(calls,6)
assert.match((await simulate('small',null)).allTexts.join(' '),/Hubungkan akun/)
assert.match((await simulate('small',{...settings,expiresAt:'2000-01-01T00:00:00Z'})).allTexts.join(' '),/kedaluwarsa/)
class Invalid extends Req{async loadString(){this.response={statusCode:401};return '{}'}}
assert.match((await simulate('medium',settings,Invalid)).allTexts.join(' '),/tidak valid/)
console.log('PASS: calculation parity, totals, refunds, goals, planned bills, 6 widget families, demo, privacy, no setup, expiry, invalid token.')

