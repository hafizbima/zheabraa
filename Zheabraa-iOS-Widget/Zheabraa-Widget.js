// Variables and calculation helpers copied from src/lib/calc.js (Zheabraa).

function isGoalDeposit(tx) {
  if (!tx) return false
  if (tx.goalType) return tx.goalType === 'deposit'
  const desc = tx.description || ''
  return (
    desc.includes('[goal-deposit]') ||
    desc.startsWith('Menabung ke ') ||
    desc.startsWith('Setor ke ')
  )
}

function isGoalWithdraw(tx) {
  if (!tx) return false
  if (tx.goalType) return tx.goalType === 'withdraw'
  const desc = tx.description || ''
  return (
    desc.includes('[goal-withdraw]') ||
    desc.startsWith('Pakai tabungan ') ||
    desc.startsWith('Tarik tabungan ')
  )
}

function withdrawalWalletCredit(tx) {
  return typeof tx.fromSavedAmount === 'number' ? tx.fromSavedAmount : (tx.amount || 0)
}

function categoryUsed(categoryId, transactions) {
  let expense = 0
  let refund = 0
  for (const t of transactions) {
    if (t.categoryId !== categoryId) continue
    if (isGoalDeposit(t) || isGoalWithdraw(t)) continue
    if (t.type === 'refund') refund += t.amount || 0
    else if (t.type === 'expense') expense += t.amount || 0
  }
  return expense - refund
}

function categoryLeft(category, transactions) {
  return (category.budgetAmount || 0) - categoryUsed(category.id, transactions)
}

// income = transaksi type='income' (satu sumber kebenaran, masuk Riwayat native)
function totalIncome(month) {
  return (month.transactions || [])
    .filter((t) => t.type === 'income')
    .reduce((a, t) => a + (t.amount || 0), 0)
}

function totalInflow(month) {
  return totalIncome(month) + (month.carryOver || 0)
}

function totalAllocated(month) {
  return (month.categories || []).reduce((a, c) => a + (c.budgetAmount || 0), 0)
}

function freeMoneySpent(transactions) {
  let expense = 0
  let refund = 0
  for (const t of transactions) {
    if (isGoalWithdraw(t)) {
      refund += withdrawalWalletCredit(t) + (t.fromVirtualSavedAmount || 0)
      continue
    }
    if (t.categoryId != null && !isGoalDeposit(t)) continue
    if (t.type === 'refund') refund += t.amount || 0
    else if (t.type === 'expense') expense += t.amount || 0
  }
  return expense - refund
}

function freePool(month) {
  return totalInflow(month) - totalAllocated(month)
}

function freeLeft(month) {
  return freePool(month) - freeMoneySpent(month.transactions || [])
}

// Jumlah hari yang masih tersedia untuk membelanjakan uang bebas.
// Hari ini ikut dihitung karena freeLeft sudah mencerminkan transaksi hari ini.
function daysRemainingInMonth(monthId, referenceDate = new Date()) {
  if (!monthId || !/^\d{4}-\d{2}$/.test(monthId)) return 0
  const [year, month] = monthId.split('-').map(Number)
  const currentId = `${referenceDate.getFullYear()}-${String(referenceDate.getMonth() + 1).padStart(2, '0')}`

  if (monthId < currentId) return 0
  if (monthId > currentId) return new Date(year, month, 0).getDate()
  return new Date(year, month, 0).getDate() - referenceDate.getDate() + 1
}

function recurringDay(template) {
  return Math.min(28, Math.max(1, template.dayOfMonth || 1))
}

function isRecurringBillPaid(month, template) {
  if (!month?.id || !template?.id) return false
  const day = recurringDay(template)
  const generatedId = `recur-${template.id}-${month.id}-${String(day).padStart(2, '0')}`
  return (month.transactions || []).some(
    (tx) => tx.id === generatedId || tx.recurringTemplateId === template.id,
  )
}

// Tagihan yang memakai Uang Bebas belum mengurangi freeLeft sebelum dibuat.
// Tagihan yang sudah digenerate sebagai transaksi tidak dihitung dua kali.
function plannedFreeBills(month, templates = [], referenceDate = new Date()) {
  if (!month?.id) return 0
  const currentId = `${referenceDate.getFullYear()}-${String(referenceDate.getMonth() + 1).padStart(2, '0')}`

  return templates
    .filter((template) => template.type === 'bill' && template.active !== false && template.categoryId == null)
    .filter((template) => !(template.skipMonths || []).includes(month.id))
    .filter(() => month.id >= currentId)
    .filter((template) => !isRecurringBillPaid(month, template))
    .reduce((total, template) => total + (template.amount || 0), 0)
}

function safeDailySpend(month, templates = [], referenceDate = new Date()) {
  // Backward-compatible form: safeDailySpend(month, referenceDate)
  if (templates instanceof Date) {
    referenceDate = templates
    templates = []
  }
  if (!Array.isArray(templates)) templates = []
  const daysRemaining = daysRemainingInMonth(month?.id, referenceDate)
  const left = freeLeft(month || {})
  const plannedBills = plannedFreeBills(month, templates, referenceDate)
  const discretionaryLeft = left - plannedBills
  return {
    amount: daysRemaining > 0 ? Math.max(0, Math.floor(discretionaryLeft / daysRemaining)) : 0,
    daysRemaining,
    left,
    plannedBills,
    discretionaryLeft,
  }
}

function categorySpentTotal(transactions) {
  return transactions
    .filter((t) => t.categoryId != null && t.type === 'expense' && !isGoalDeposit(t) && !isGoalWithdraw(t))
    .reduce((a, t) => a + (t.amount || 0), 0)
}

// total uang tersisa bulan ini: carry pocket biasa + sisa uang bebas + seluruh tabungan
// (tabungan tetap "uang kamu" — tidak hilang hanya karena dialokasikan ke target)
function isSavingCategory(c) {
  return Boolean(c && (c.goalAmount > 0 || c.savedAmount > 0 || c.pocketType === 'saving'))
}

function savingCategoryOrdinaryResidual(category, transactions) {
  const budget = category.budgetAmount || 0
  const used = categoryUsed(category.id, transactions)
  const budgetSaved = Math.max(0, budget - Math.max(0, used))
  return (budget - used) - budgetSaved
}

function monthLeftTotal(month) {
  const txs = month.transactions || []
  const cats = month.categories || []
  const catLeft = cats
    .filter((c) => !isSavingCategory(c))
    .reduce((a, c) => a + categoryLeft(c, txs), 0)
  const savingResidual = cats
    .filter((c) => isSavingCategory(c))
    .reduce((a, c) => a + savingCategoryOrdinaryResidual(c, txs), 0)
  const savings = cats.reduce((a, c) => a + (isSavingCategory(c) ? goalSaved(c, txs).saved : 0), 0)
  return catLeft + savingResidual + freeLeft(month) + savings
}

// carry-over bulan berikutnya: kategori biasa (bukan tabungan) + uang bebas
// + selisih pengeluaran/refund biasa di atas/bawah porsi tabungan
function carryOverAmount(month) {
  const txs = month.transactions || []
  const cats = month.categories || []
  const catLeft = cats
    .filter((c) => !isSavingCategory(c))
    .reduce((a, c) => a + categoryLeft(c, txs), 0)
  const savingResidual = cats
    .filter((c) => isSavingCategory(c))
    .reduce((a, c) => a + savingCategoryOrdinaryResidual(c, txs), 0)
  return catLeft + savingResidual + freeLeft(month)
}

function walletBalance(wallet, allTransactions) {
  let inflow = 0
  let outflow = 0
  for (const tx of allTransactions) {
    if (tx.type === 'transfer') {
      if (tx.walletId === wallet.id) outflow += tx.amount || 0
      if (tx.toWalletId === wallet.id) inflow += tx.amount || 0
      continue
    }
    if (tx.walletId !== wallet.id) continue
    if (isGoalWithdraw(tx)) inflow += withdrawalWalletCredit(tx)
    else if (tx.type === 'refund' || tx.type === 'income') inflow += tx.amount || 0
    else outflow += tx.amount || 0
  }
  return (wallet.openingBalance || 0) + inflow - outflow
}

// Mode 1 rekening: semua uang ada di satu dompet → transaksi tanpa walletId
// dianggap milik rekening utama (income kini transaksi type='income', bukan jsonb)
function singleWalletBalance(wallet, months) {
  let inflow = 0
  let outflow = 0
  for (const tx of allTransactions(months)) {
    if (tx.type === 'transfer') {
      const from = tx.walletId ?? wallet.id
      const to = tx.toWalletId ?? wallet.id
      if (from === wallet.id) outflow += tx.amount || 0
      if (to === wallet.id) inflow += tx.amount || 0
      continue
    }
    const wid = tx.walletId ?? wallet.id
    if (wid !== wallet.id) continue
    if (isGoalWithdraw(tx)) inflow += withdrawalWalletCredit(tx)
    else if (tx.type === 'refund' || tx.type === 'income') inflow += tx.amount || 0
    else outflow += tx.amount || 0
  }
  return (wallet.openingBalance || 0) + inflow - outflow
}

function allTransactions(months) {
  return Object.values(months).flatMap((m) => m.transactions || [])
}

function categoryStatus(category, transactions) {
  const budget = category.budgetAmount || 0
  const used = Math.max(0, categoryUsed(category.id, transactions))
  if (budget <= 0) return { used, budget, status: 'none', pct: 0 }
  const pct = Math.max(0, Math.min(100, Math.round((used / budget) * 100)))
  const status = used > budget ? 'over' : used >= budget * 0.8 ? 'warn' : 'ok'
  return { used, budget, status, pct }
}

// Tabungan: saldo terkumpul = savedAmount (bulan lalu) + (budget − used bulan ini)
function goalSaved(category, transactions) {
  const saved = (category.savedAmount || 0) + Math.max(0, (category.budgetAmount || 0) - Math.max(0, categoryUsed(category.id, transactions)))
  const goal = category.goalAmount || 0
  return { saved, goal, pct: goal > 0 ? Math.min(100, Math.round((saved / goal) * 100)) : 0, done: goal > 0 && saved >= goal }
}




// Zheabraa - iOS widgets for Scriptable
// Setup by running in Scriptable. Never insert a service_role or secret key.
const APP_URL = 'https://zheabraa.vercel.app/'
const KEY = 'zheabraa.widget.v1'
const COLORS = { bg:'#0B1925', surface:'#193142', text:'#F5FAFF', muted:'#A9BECC', teal:'#56E0C5', red:'#FF9A9B', amber:'#FFD17E' }
const FAMILIES = ['small','medium','large','accessoryRectangular','accessoryCircular','accessoryInline']
const NAMES = ['Small','Medium','Large','Lock Screen – kotak','Lock Screen – bulat','Lock Screen – inline']

function localMonth(date = new Date()) {
  return date.getFullYear() + '-' + String(date.getMonth()+1).padStart(2,'0')
}
function labelMonth(id) {
  const labels = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des']
  return labels[Number(id.slice(5,7))-1] + ' ' + id.slice(0,4)
}
function rupiah(n) {
  const v = Math.round(Number(n))
  return (v < 0 ? '-Rp ' : 'Rp ') + String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g,'.')
}
function compact(n) {
  const v = Math.round(Number(n)), abs = Math.abs(v)
  const sign = v < 0 ? '-' : ''
  if (abs >= 1e9) return sign+'Rp '+(Math.round(abs/1e8)/10).toString().replace('.',',')+' M'
  if (abs >= 1e6) return sign+'Rp '+(Math.round(abs/1e5)/10).toString().replace('.',',')+' jt'
  if (abs >= 1e3) return sign+'Rp '+(Math.round(abs/100)/10).toString().replace('.',',')+' rb'
  return rupiah(v)
}
function numeric(v) {
  const n = Number(v ?? 0)
  if (!Number.isSafeInteger(n)) throw new Error('Nominal tidak valid.')
  return n
}
function summary(payload, expectedMonth, referenceDate = new Date()) {
  if (!payload || !Object.prototype.hasOwnProperty.call(payload, 'month')) throw new Error('Respons widget tidak valid.')
  if (payload.month === null) return null
  const m = payload.month
  if (m.id !== expectedMonth || !Array.isArray(m.categories) || !Array.isArray(m.transactions) || !Array.isArray(payload.templates)) throw new Error('Respons widget tidak valid.')
  const month = {
    id:m.id,
    carryOver:numeric(m.carryOver),
    categories:m.categories.map(c=>({...c,budgetAmount:numeric(c.budgetAmount),goalAmount:numeric(c.goalAmount),savedAmount:numeric(c.savedAmount)})),
    transactions:m.transactions.map(t=>({...t,amount:numeric(t.amount)}))
  }
  const templates = payload.templates.map(t=>({...t, amount:numeric(t.amount)}))
  const transactions = month.transactions
  // Internal savings movements and transfers are not consumption.
  const spent = transactions.reduce((sum,t) =>
    isGoalDeposit(t) || isGoalWithdraw(t) ? sum : sum + (t.type === 'expense' ? t.amount : t.type === 'refund' ? -t.amount : 0), 0)
  const pockets = month.categories.map(c=>{
    const saving = isSavingCategory(c)
    const status = categoryStatus(c,transactions)
    const saved = goalSaved(c,transactions)
    return {name:c.name, color:c.color, saving, amount:saving?saved.saved:categoryLeft(c,transactions),
      budget:saving?saved.goal:c.budgetAmount, pct:saving?saved.pct:status.pct, status:saving?'ok':status.status}
  })
  return {month:month.id, inflow:totalInflow(month), spent, total:monthLeftTotal(month),
    free:freeLeft(month), allocated:totalAllocated(month), pool:freePool(month), pockets,
    daily:safeDailySpend(month,templates,referenceDate)}
}
function getSettings() {
  if (!Keychain.contains(KEY)) return null
  try {
    const s=JSON.parse(Keychain.get(KEY))
    if (!s.token || !s.url || !s.key) return null
    return s
  } catch { return null }
}
function saveSettings(s) { Keychain.set(KEY, JSON.stringify(s)) }
function validateProject(input) {
  const url = input.trim().replace(/\/+$/,'')
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)) throw new Error('Gunakan Project URL resmi https://…supabase.co.')
  return url
}
function validateKey(input) {
  const key=input.trim()
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return key
  try {
    const parts=key.split('.')
    if(parts.length!==3) throw 0
    let base=parts[1].replace(/-/g,'+').replace(/_/g,'/')
    while(base.length%4)base+='='
    const role=JSON.parse(Data.fromBase64String(base).toRawString()).role
    if(role==='anon')return key
  } catch {}
  throw new Error('Gunakan publishable key atau legacy anon key. Secret/service_role ditolak.')
}
async function api(s,path,body,accessToken) {
  const req=new Request(s.url+path)
  req.method='POST'
  req.timeoutInterval=12
  const headers={'apikey':s.key,'Content-Type':'application/json','Accept':'application/json'}
  if(accessToken)headers.Authorization='Bearer '+accessToken
  else if(s.key.startsWith('eyJ'))headers.Authorization='Bearer '+s.key
  req.headers=headers
  req.body=JSON.stringify(body)
  let raw
  try { raw=await req.loadString() } catch { throw new Error('Koneksi ke Supabase gagal.') }
  const status=req.response?.statusCode
  if(status<200 || status>=300){
    let code
    try {code=JSON.parse(raw).code} catch {}
    if(code==='28000'||status===401)throw new Error('Akses tidak valid atau kedaluwarsa. Hubungkan kembali.')
    if(status===404 || code==='PGRST202')throw new Error('RPC widget belum tersedia. Jalankan migration SQL.')
    if(status===429)throw new Error('Terlalu banyak permintaan. Coba lagi nanti.')
    throw new Error('Supabase menolak permintaan (HTTP '+status+').')
  }
  if(!raw || status===204)return null
  try {return JSON.parse(raw)} catch {throw new Error('Respons Supabase tidak valid.')}
}
function rpc(s,name,body,accessToken) {return api(s,'/rest/v1/rpc/'+name,body,accessToken)}
async function fetchSummary(s, date=new Date()) {
  if(!s)throw new Error('Jalankan script untuk menghubungkan akun.')
  if(s.expiresAt && Date.parse(s.expiresAt)<=Date.now())throw new Error('Token kedaluwarsa. Hubungkan kembali.')
  const month=localMonth(date)
  const payload=await rpc(s,'zheabraa_widget_read',{p_token:s.token,p_month:month})
  return summary(payload,month,date)
}
async function message(title,text) {
  const a=new Alert(); a.title=title; a.message=text; a.addAction('OK'); await a.presentAlert()
}
async function choose(title,options,description='') {
  const a=new Alert();a.title=title;a.message=description
  for(const option of options)a.addAction(option)
  a.addCancelAction('Batal')
  return await a.presentSheet()
}
async function connect(previous) {
  const setup=new Alert();setup.title='Hubungkan Supabase'
  setup.message='Masukkan Project URL dan publishable/anon key dari project Zheabraa. Jangan gunakan service_role/secret.'
  setup.addTextField('https://project.supabase.co',previous?.url||'')
  setup.addTextField('Publishable / anon key',previous?.key||'')
  setup.addAction('Lanjut');setup.addCancelAction('Batal')
  if(await setup.presentAlert()===-1)return null
  const s={url:validateProject(setup.textFieldValue(0)),key:validateKey(setup.textFieldValue(1)),lockShow:previous?.lockShow===true}
  const login=new Alert();login.title='Masuk ke Zheabraa'
  login.message='Gunakan akun Zheabraa yang sama. Password dan sesi login tidak disimpan. Hanya token widget khusus baca yang disimpan di Keychain.'
  login.addTextField('Email')
  login.addSecureTextField('Password')
  login.addAction('Hubungkan');login.addCancelAction('Batal')
  if(await login.presentAlert()===-1)return null
  const email=login.textFieldValue(0).trim()
  let password=login.textFieldValue(1)
  if(!email || !password)throw new Error('Email dan password wajib diisi.')
  let auth
  try {
    auth=await api(s,'/auth/v1/token?grant_type=password',{email,password})
  } finally {password=''}
  if(!auth?.access_token)throw new Error('Login gagal. Periksa akun Zheabraa.')
  try {
    const issued=await rpc(s,'zheabraa_widget_issue',{},auth.access_token)
    if(!/^[0-9a-f]{64}$/.test(issued?.token||'')||!issued?.expires_at)throw new Error('Token widget tidak valid.')
    s.token=issued.token;s.expiresAt=issued.expires_at
    // Check the endpoint before persisting the credential.
    try {await fetchSummary(s)} catch(e) {
      try {await rpc(s,'zheabraa_widget_revoke',{p_token:s.token})} catch {}
      throw e
    }
    // Revoke the old token only after the new one is usable and stored.
    saveSettings(s)
    let oldNotRevoked=false
    if(previous?.token){
      try {await rpc(previous,'zheabraa_widget_revoke',{p_token:previous.token})} catch {oldNotRevoked=true}
    }
    if(oldNotRevoked)await message('Token lama belum dicabut','Cabut token lama dari SQL Editor sesuai panduan.')
    return s
  } finally {
    // Best effort: revoke the temporary Supabase Auth session locally.
    try{await api(s,'/auth/v1/logout?scope=local',{},auth.access_token)}catch{}
    auth=null
  }
}
function mockSummary() {
  const month=localMonth()
  return summary({month:{id:month,carryOver:450000,categories:[
    {id:'a',name:'Makan',budgetAmount:1000000,goalAmount:0,savedAmount:0,color:'#56E0C5'},
    {id:'b',name:'Transportasi',budgetAmount:600000,goalAmount:0,savedAmount:0,color:'#68A7FF'},
    {id:'c',name:'Hiburan',budgetAmount:300000,goalAmount:0,savedAmount:0,color:'#FFD17E'},
    {id:'d',name:'Dana darurat',budgetAmount:700000,goalAmount:5000000,savedAmount:1800000,color:'#C9A5FF'}
  ],transactions:[
    {type:'income',amount:5000000,categoryId:null},
    {type:'expense',amount:650000,categoryId:'a'},
    {type:'expense',amount:200000,categoryId:'b'},
    {type:'expense',amount:170000,categoryId:'c'},
    {type:'expense',amount:300000,categoryId:null}
  ]},templates:[]},month)
}
function color(hex,fallback=COLORS.teal) {
  return new Color(/^#[0-9a-fA-F]{6}$/.test(hex||'')?hex:fallback)
}
function text(parent,value,size,hex=COLORS.text,weight='regular') {
  const item=parent.addText(String(value))
  item.font=weight==='bold'?Font.boldSystemFont(size):weight==='semibold'?Font.semiboldSystemFont(size):Font.systemFont(size)
  item.textColor=color(hex,COLORS.text);item.lineLimit=1;item.minimumScaleFactor=0.62
  return item
}
function stack(parent,vertical=false) {
  const s=parent.addStack()
  if(vertical)s.layoutVertically()
  else{s.layoutHorizontally();s.centerAlignContent()}
  return s
}
function baseWidget(lock=false) {
  const w=new ListWidget();w.url=APP_URL;w.spacing=0
  w.refreshAfterDate=new Date(Date.now()+15*60*1000)
  if(lock){w.setPadding(0,0,0,0)}
  else{w.backgroundColor=color(COLORS.bg);w.setPadding(12,14,12,14)}
  return w
}
function header(w,s,demo) {
  const row=stack(w)
  text(row,demo?'ZHEABRAA · DEMO':'ZHEABRAA',10,COLORS.teal,'bold')
  row.addSpacer()
  text(row,labelMonth(s.month),10,COLORS.muted,'semibold')
}
function footer(w,demo){
  const r=stack(w)
  text(r,demo?'Data contoh':'Sinkron '+new Date().toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit',hour12:false}),9,COLORS.muted)
  r.addSpacer()
  text(r,'↗',11,COLORS.teal,'bold')
}
function amountText(parent,amount,size,hex=COLORS.text) {
  text(parent,rupiah(amount),size,amount<0?COLORS.red:hex,'bold')
}
function metric(parent,label,value,hex=COLORS.text){
  const c=stack(parent,true)
  text(c,label,10,COLORS.muted,'semibold')
  amountText(c,value,16,hex)
  return c
}
function pocket(parent,p){
  const r=stack(parent)
  text(r,p.name,12,COLORS.text,'semibold')
  r.addSpacer(6)
  text(r,p.saving?compact(p.amount)+' terkumpul':compact(p.amount)+' sisa',12,p.amount<0?COLORS.red:COLORS.text,'bold')
  parent.addSpacer(3)
  const b=stack(parent)
  // fixed-size progress fill; sized for the narrowest supported large widget.
  const track=b.addStack();track.layoutHorizontally();track.size=new Size(155,6)
  track.backgroundColor=color(COLORS.surface);track.cornerRadius=3
  const pct=Math.max(0,Math.min(100,Number(p.pct)||0))
  if(pct>0){
    const fill=track.addStack();fill.size=new Size(Math.max(3,Math.round(155*pct/100)),6)
    fill.backgroundColor=color(p.status==='over'?COLORS.red:p.status==='warn'?COLORS.amber:p.color)
    fill.cornerRadius=3
  }
  track.addSpacer()
  b.addSpacer(8);text(b,p.budget>0?Math.round(pct)+'% '+(p.saving?'target':'terpakai'):'Tanpa target',10,COLORS.muted)
}
function render(s,family,opts={}) {
  const lock=family.startsWith('accessory')
  const w=baseWidget(lock)
  if(lock) {
    if(opts.demo || opts.lockShow) {
      if(family==='accessoryInline'){
        text(w,(opts.demo?'Demo · ':'')+'Bebas '+compact(s.free),12,COLORS.text,'semibold')
      }else if(family==='accessoryCircular'){
        w.addAccessoryWidgetBackground=true;w.addSpacer()
        const a=text(w,opts.demo?'DEMO':'Bebas',10);a.centerAlignText()
        const b=text(w,compact(s.free),12,COLORS.text,'bold');b.centerAlignText();w.addSpacer()
      }else{
        text(w,opts.demo?'ZHEABRAA · DEMO':'ZHEABRAA',10,COLORS.text,'bold')
        text(w,'Bebas '+compact(s.free),15,COLORS.text,'bold')
        text(w,'Total '+compact(s.total)+' · '+labelMonth(s.month),11)
      }
    }else{
      if(family==='accessoryCircular'){w.addAccessoryWidgetBackground=true;w.addSpacer();const b=text(w,'ZB',16,COLORS.text,'bold');b.centerAlignText();w.addSpacer()}
      else{text(w,'Zheabraa · Buka budget',12,COLORS.text,'semibold')}
    }
    return w
  }
  header(w,s,opts.demo);w.addSpacer()
  if(family==='small'){
    text(w,'Sisa total',11,COLORS.muted,'semibold')
    amountText(w,s.total,23,COLORS.teal)
    w.addSpacer(8)
    text(w,'Uang bebas',10,COLORS.muted)
    amountText(w,s.free,15)
    w.addSpacer();footer(w,opts.demo);return w
  }
  text(w,'Sisa uang bebas',11,COLORS.muted,'semibold')
  amountText(w,s.free,24,COLORS.teal)
  w.addSpacer(5)
  const row=stack(w);metric(row,'Pemasukan + carry',s.inflow);row.addSpacer();metric(row,'Belanja neto',s.spent)
  if(family==='medium'){
    w.addSpacer(4)
    text(w,'Sisa total '+rupiah(s.total),11,COLORS.teal,'semibold')
    w.addSpacer();footer(w,opts.demo);return w
  }
  w.addSpacer(8)
  const more=stack(w);metric(more,'Sisa total',s.total,COLORS.teal);more.addSpacer();metric(more,'Alokasi pocket',s.allocated)
  w.addSpacer(8)
  const h=stack(w);text(h,'Pocket',12,COLORS.text,'bold');h.addSpacer();text(h,String(s.pockets.length)+' pocket',10,COLORS.muted)
  w.addSpacer(7)
  for(const p of s.pockets.slice(0,3)){pocket(w,p);w.addSpacer(7)}
  if(!s.pockets.length)text(w,'Belum ada pocket',12,COLORS.muted)
  if(s.pockets.length>3)text(w,'+'+(s.pockets.length-3)+' pocket lainnya',10,COLORS.muted)
  w.addSpacer();footer(w,opts.demo)
  return w
}
function statusWidget(family,label){
  const lock=family.startsWith('accessory'),w=baseWidget(lock)
  if(family==='accessoryInline'){text(w,'Zheabraa · Buka app',12);return w}
  if(family==='accessoryCircular'){w.addAccessoryWidgetBackground=true;w.addSpacer();const b=text(w,'ZB',16,COLORS.text,'bold');b.centerAlignText();w.addSpacer();return w}
  text(w,'ZHEABRAA',10,lock?COLORS.text:COLORS.teal,'bold')
  w.addSpacer(4)
  const t=text(w,label,lock?11:15,COLORS.text,'semibold');t.lineLimit=lock?2:3
  if(!lock){w.addSpacer();const u=text(w,'Buka Scriptable untuk menyiapkan atau memperbaiki koneksi.',10,COLORS.muted);u.lineLimit=3}
  return w
}
async function preview(w,family){
  const methods={small:'presentSmall',medium:'presentMedium',large:'presentLarge',accessoryCircular:'presentAccessoryCircular',accessoryRectangular:'presentAccessoryRectangular',accessoryInline:'presentAccessoryInline'}
  if(typeof w[methods[family]]!=='function')throw new Error('Versi Scriptable/iOS tidak mendukung ukuran ini.')
  await w[methods[family]]()
}
async function inApp(){
  let s=getSettings()
  const actions=s?['Pratinjau data asli','Pratinjau demo','Atur privasi Lock Screen','Hubungkan ulang','Putuskan koneksi']:['Hubungkan akun','Pratinjau demo']
  const option=await choose('Zheabraa Widget',actions,s?'Token widget tersimpan di Keychain.':'Hubungkan satu kali, lalu tambahkan widget Scriptable di Home Screen.')
  if(option<0)return
  const selected=actions[option]
  if(selected==='Hubungkan akun'||selected==='Hubungkan ulang'){
    if(await connect(s))await message('Terhubung','Widget siap ditambahkan. Pilih script Zheabraa Widget dari pengaturan widget Scriptable.')
  }else if(selected==='Atur privasi Lock Screen'){
    const mode=await choose('Privasi Lock Screen',['Sembunyikan nominal','Tampilkan nominal'],'Nominal dapat terlihat oleh orang yang melihat layar terkunci.')
    if(mode>=0){s.lockShow=mode===1;saveSettings(s)}
  }else if(selected==='Putuskan koneksi'){
    const confirmation=await choose('Putuskan dari perangkat ini?',['Cabut token dan hapus koneksi'],'Widget lain milik perangkat ini memakai token yang sama.')
    if(confirmation===0){await rpc(s,'zheabraa_widget_revoke',{p_token:s.token});Keychain.remove(KEY);await message('Terputus','Token perangkat dicabut.')}
  }else {
    const demo=selected==='Pratinjau demo'
    const i=await choose('Ukuran widget',NAMES)
    if(i<0)return
    const output=demo?mockSummary():await fetchSummary(s)
    await preview(output?render(output,FAMILIES[i],{demo,lockShow:s?.lockShow===true}):statusWidget(FAMILIES[i],'Belum ada budget bulan ini'),FAMILIES[i])
  }
}
async function main(){
  if(config.runsInWidget){
    const family=FAMILIES.includes(config.widgetFamily)?config.widgetFamily:'large'
    let widget
    try {
      const s=getSettings()
      if(!s)widget=statusWidget(family,'Hubungkan akun')
      else if(family.startsWith('accessory')&&!s.lockShow) {
        // Do not request financial data when the Lock Screen is in privacy mode.
        widget=render({month:localMonth()},family,{lockShow:false})
      }else{
        const result=await fetchSummary(s)
        widget=result?render(result,family,{lockShow:s.lockShow===true}):statusWidget(family,'Belum ada budget bulan ini')
      }
    } catch(e){widget=statusWidget(family,e.message||'Data tidak tersedia')}
    Script.setWidget(widget)
  }else{
    try{await inApp()}catch(e){await message('Widget belum siap',e.message||'Terjadi kesalahan.')}
  }
  Script.complete()
}


await main();
