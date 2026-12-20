import { categories, today, period, getAll, upsert, remove, makeBackup, readBackup, merge } from './ledger.js'
import { lineChart, categoryChart, badge } from './charts.js'
import { icon } from './icons.js'

const $ = id => document.getElementById(id)
const all = query => document.querySelectorAll(query)
const on = (id, fn) => $(id).addEventListener('click', fn)
const show = (id, flag) => { $(id).hidden = !flag }
const set = (id, text) => { $(id).textContent = text }
const selected = (btn, value) => btn.setAttribute('aria-pressed', String(value))
const showError = (id, msg) => { set(id,msg); show(id,!!msg) }
const pad = value => String(value).padStart(2, '0')
const sum = list => list.reduce((total,r) => total + r.cents, 0)
const numbers = new Intl.NumberFormat('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2})
const money = cents => muted ? '••••' : numbers.format(cents / 100)
const cash = cents => '¥' + money(cents)
const sort = (a,b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time) || b.createdAt - a.createdAt
const mark = (selector,key,value) => all(selector).forEach(btn => selected(btn,btn.dataset[key] === value))

let records = [], rows = [], kind = 'week', offset = 0, anchor = today(), range = period('week')
let chart = 'line', category = '全部', editing = null, categoryInput = '餐饮', demo = false
let limit = 10, muted = false, busy = false, toastTimeout, readId = 0
try { muted = localStorage.getItem('hide-money') === 'yes' } catch {}
for(const slot of all('[data-icon]')) slot.outerHTML = icon(slot.dataset.icon)
function toast(message) {
  clearTimeout(toastTimeout)
  set('toast',message)
  show('toast',true)
  toastTimeout = setTimeout(() => show('toast',false),2600)
}
function exampleRecords() {
  const data = [
    [0,'12:26','公司楼下的午餐',0,3250],[0,'08:31','地铁上班',1,400],
    [1,'20:05','超市买水果',2,4280],[1,'14:10','和朋友喝咖啡',0,5600],
    [2,'18:05','回家打车',1,2400],[3,'19:42','周末聚餐',0,16800],
    [4,'12:00','手机话费',3,5000],[5,'16:26','买了两本书',6,8900],
    [6,'10:10','早点和豆浆',0,1200],[6,'20:00','看电影',4,3850]
  ]
  const shift = (n) => new Date(Date.parse(anchor) - n * 86400000).toISOString().slice(0,10)
  for (let d=7;d<365;d+=2+(d%3===0?1:0)) {
    const item = data[d%10]
    data.push([d,item[1],item[2],item[3],item[4] + (d%5)*150])
  }
  return data.map(([d,time,scene,c,cents],i) => ({id:'demo'+i,date:shift(d),time,scene,category:categories[c],cents,createdAt:i}))
}
function resizeTotals() {
  const total = $('total')
  total.style.fontSize = ''
  const max = total.parentNode.clientWidth - total.previousElementSibling.offsetWidth - 11
  if (max > 0 && total.offsetWidth > max) total.style.fontSize = Math.max(15,parseFloat(getComputedStyle(total).fontSize) * max / total.offsetWidth) + 'px'
  const stats = $('count').parentElement.parentElement
  stats.classList.toggle('wide',false)
  if (stats.scrollWidth > stats.clientWidth) stats.classList.add('wide')
}
function renderChart() {
  show('unit', chart === 'line' && !muted)
  show('plot', chart === 'line')
  show('breakdown',chart === 'category')
  mark('[data-chart]', 'chart', chart)
  if (chart === 'line') {
    lineChart($('plot'), rows, range, kind, cash, muted)
    $('breakdown').replaceChildren()
  } else {
    categoryChart($('breakdown'), rows, sum(rows), cash, muted, name => {
      resetFilter()
      setFilter('chips',true)
      category = name
      renderRows()
      document.querySelector('.details').scrollIntoView({block:'nearest'})
    })
    $('plot').replaceChildren()
  }
}
function render() {
  range = period(kind,offset,anchor)
  rows = (demo ? exampleRecords() : records).filter(r => r.date >= range.start && r.date <= range.end).sort(sort)
  const total = sum(rows)
  show('demo',demo)
  $('next').disabled = offset === 0
  $('prev').disabled = range.start < '0003-01-01'
  let start = range.start.replaceAll('-','.')
  let end = range.end.replaceAll('-','.')
  if (range.start.slice(0,4) === range.end.slice(0,4)) end = end.slice(5)
  set('date-label',start + ' – ' + end)
  mark('[data-period]','period',kind)
  selected($('privacy'),muted)
  $('privacy').setAttribute('aria-label',muted?'显示金额':'隐藏金额')
  $('privacy').innerHTML = icon(muted?'EyeOff':'Eye')
  set('total',money(total))
  set('average-label', kind === 'year' ? '月均支出' : '日均支出')
  set('average',cash(Math.round(total / range.buckets.length)))
  set('count',rows.length.toLocaleString('zh-CN') + ' 笔')
  resizeTotals()
  renderChart()
  renderRows()
}
async function load() {
  const id = ++readId
  try {
    const result = await getAll()
    if (id !== readId) return
    records = result
    show('failure',false)
    if (records.length) demo = false
  } catch (err) { showError('failure',err.message) }
  if (id === readId) render()
}
function renderRows() {
  const box = $('rows')
  box.replaceChildren()
  const search = $('search').value.trim().toLowerCase()
  const list = rows.filter(r => (category === '全部' || r.category === category) && r.scene.toLowerCase().includes(search))
  mark('#chips button','category',category)
  if (category !== '全部' || search) {
    const summary = document.createElement('div')
    summary.className = 'filter-summary'
    summary.innerHTML = `<span>筛选结果 · ${list.length} 笔 · ${cash(sum(list))}</span><button class="link">清除筛选</button>`
    summary.querySelector('button').onclick = () => { resetFilter(); renderRows() }
    box.append(summary)
  }
  if (!list.length) {
    const empty = document.createElement('div')
    empty.className = 'empty'
    if (rows.length) empty.innerHTML = `${icon('SearchX')}<span>没有符合条件的账单</span>`
    else if (!records.length && !demo && !offset) {
      empty.innerHTML = `<img src="./book.svg" alt=""><b>还没有支出记录</b><button class="link">查看示例账本</button>`
      empty.querySelector('button').onclick = () => { demo = true; changeRange(kind,0); window.scrollTo(0,0) }
    } else {
      empty.innerHTML = `<img src="./book.svg" alt=""><span>这个时段没有支出记录</span><button class="link">${offset ? '回到最近' : '记一笔'}</button>`
      empty.querySelector('button').onclick = () => offset ? changeRange(kind,0) : openEditor()
    }
    box.append(empty)
    return
  }
  const days = new Map()
  for (const r of list) days.set(r.date,(days.get(r.date) || 0) + r.cents)
  let day = ''
  const yesterday = new Date(Date.parse(anchor) - 86400000).toISOString().slice(0,10)
  for (const r of list.slice(0,limit)) {
    if (day !== r.date) {
      day = r.date
      const d = new Date(day+'T12:00:00Z')
      const prefix = day === anchor ? '今天' : day === yesterday ? '昨天' : '周' + '日一二三四五六'[d.getUTCDay()]
      const label = (day.slice(0,4) === anchor.slice(0,4) ? '' : day.slice(0,4) + '年') + (d.getUTCMonth()+1) + '月' + d.getUTCDate() + '日'
      const bar = document.createElement('div')
      bar.className = 'day'
      bar.innerHTML = `<span>${label} · ${prefix}</span><span>${cash(days.get(day))}</span>`
      box.append(bar)
    }
    const btn = document.createElement('button')
    btn.className = 'bill'
    btn.innerHTML = `<span class="bill-info">${badge(r.category)}<span class="bill-copy"><span></span><small>${r.category} · ${r.time}</small></span></span><b>−${cash(r.cents)}</b>`
    btn.querySelector('.bill-copy span').textContent = r.scene
    btn.onclick = () => demo ? toast('示例仅供查看，点“记一笔”即可开始自己的账本') : openEditor(r)
    box.append(btn)
  }
  if (list.length > limit) {
    const more = document.createElement('button')
    more.className = 'link more'
    more.textContent = `查看更多（剩余 ${list.length-limit} 笔）`
    more.onclick = () => { limit += 30; renderRows() }
    box.append(more)
  }
}
function setFilter(key,visible) {
  show(key,visible)
  $(key === 'search' ? 'search-btn' : 'filter-btn').setAttribute('aria-expanded',String(visible))
  document.querySelector('.filters').hidden = $('chips').hidden && $('search').hidden
  if (!visible) {
    if (key === 'search') $('search').value = ''
    else category = '全部'
  }
  limit = 10
}
function resetFilter() { setFilter('search',false); setFilter('chips',false) }
function changeRange(nextKind,nextOffset) {
  kind = nextKind
  offset = nextOffset
  resetFilter()
  render()
}
for (const c of ['全部',...categories]) {
  const btn = document.createElement('button')
  btn.dataset.category = c
  btn.textContent = c
  btn.onclick = () => { category = c; limit = 10; renderRows() }
  $('chips').append(btn)
}
on('search-btn', () => {
  setFilter('search',$('search').hidden)
  if (!$('search').hidden) $('search').focus()
  renderRows()
})
$('search').oninput = () => { limit=10; renderRows() }
on('filter-btn', () => { setFilter('chips',$('chips').hidden); renderRows() })
on('privacy',() => {
  muted = !muted
  try { localStorage.setItem('hide-money',muted?'yes':'no') } catch {}
  render()
})
on('prev',() => changeRange(kind,offset-1))
on('next',() => changeRange(kind,Math.min(offset+1,0)))
on('leave',() => { demo = false; changeRange(kind,0) })
all('[data-period]').forEach(btn => btn.onclick = () => changeRange(btn.dataset.period,0))
all('[data-chart]').forEach(btn => btn.onclick = () => { chart = btn.dataset.chart; renderChart() })

// 记账与修改
for (const c of categories) {
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.dataset.category = c
  btn.innerHTML = badge(c) + c
  btn.onclick = () => { categoryInput = c; mark('#categories button','category',c) }
  $('categories').append(btn)
}
all('.close').forEach(btn => btn.onclick = () => { if (!busy) btn.closest('dialog').close() })
all('dialog').forEach(d => d.oncancel = e => { if (busy) e.preventDefault() })
function openEditor(row = null) {
  editing = row
  const now = new Date()
  set('editor-title',row?'编辑账单':'记一笔')
  set('save',row?'保存修改':'保存')
  show('del',!!row)
  show('input-error',false)
  $('money').value = row ? (row.cents/100).toFixed(2) : ''
  categoryInput = row?.category || '餐饮'
  mark('#categories button','category',categoryInput)
  $('scene').value = row?.scene || ''
  $('date').max = today()
  $('date').value = row?.date || today()
  $('time').value = row?.time || pad(now.getHours()) + ':' + pad(now.getMinutes())
  $('editor').showModal()
  if (!row) $('money').focus()
}
all('.add').forEach(btn => btn.onclick = () => openEditor())
function ask(title,detail,verb,danger = false) {
  set('confirm-title',title)
  set('confirm-detail',detail)
  set('accept',verb)
  $('accept').classList.toggle('danger',danger)
  const modal = $('confirm')
  modal.returnValue = ''
  return new Promise(resolve => {
    modal.onclose = () => resolve(modal.returnValue === 'ok')
    modal.showModal()
  })
}
on('accept',() => $('confirm').close('ok'))
on('cancel',() => $('confirm').close('cancel'))
function focusDate(date) {
  anchor = today()
  if (date >= range.start && date <= range.end) return
  const diff = Math.round((Date.parse(anchor) - Date.parse(date))/86400000)
  const monthDiff = (+anchor.slice(0,4)- +date.slice(0,4))*12 + +anchor.slice(5,7) - +date.slice(5,7)
  if (diff < 7) { offset=0; return }
  if (kind === 'week' && diff < 30) kind = 'month'
  else if (monthDiff < 12 || diff >= 30) kind = 'year'
  offset = kind === 'year' ? -Math.floor(monthDiff/12) : 0
}
function lock(value) {
  busy = value
  for(const id of ['save','del','import','export']) $(id).disabled = value
}
$('expense').onsubmit = async e => {
  e.preventDefault()
  if (busy) return
  const raw = $('money').value.trim().replace(/[。．,，]/g,'.')
  const scene = $('scene').value.trim()
  const date = $('date').value, time = $('time').value.slice(0,5)
  if (!/^(?:\d{1,9}(?:\.\d{0,2})?|\.\d{1,2})$/.test(raw) || !Number(raw))
    return showError('input-error','请输入大于 0 的金额，最多 9 位整数、2 位小数')
  if (!scene) return showError('input-error','请写下这笔钱花在了哪里')
  if (!date || date < $('date').min || date > today() || !time)
    return showError('input-error','请填写消费日期和时间，日期不能晚于今天')
  const [yuan,fen=''] = raw.split('.')
  const cents = Number(yuan)*100 + Number(fen.padEnd(2,'0'))
  lock(true)
  try {
    const row = { id:editing?.id || crypto.randomUUID(), createdAt:editing?.createdAt ?? Date.now(), cents, scene, category:categoryInput, date, time }
    await upsert(row)
    demo = false
    focusDate(date)
    resetFilter()
    $('editor').close()
    await load()
    navigator.storage?.persist?.().catch(() => {})
    toast(editing?'已保存修改':'已记下这笔支出')
  } catch (err) { showError('input-error',err.message) }
  finally { lock(false) }
}
on('del',async () => {
  if (!editing || busy || !await ask('删除这笔支出？',editing.date + ' · ' + editing.scene + ' · ' + cash(editing.cents),'删除',true)) return
  lock(true)
  try {
    await remove(editing.id)
    $('editor').close()
    await load()
    toast('已删除账单')
  } catch (err) { showError('input-error',err.message) }
  finally { lock(false) }
})

// 备份只包含真实账单，示例永远留在内存中。
on('settings', () => {
  set('local-count',`本机账本 · ${records.length} 笔支出`)
  show('file-error',false)
  $('data').showModal()
})
on('export',async () => {
  if (!records.length) return showError('file-error','本机还没有需要备份的账单')
  show('file-error',false)
  try {
    const file = new File([makeBackup(records)],`小橘记账-${today()}.json`,{type:'application/json'})
    if (navigator.canShare?.({files:[file]}) && navigator.maxTouchPoints > 0) {
      try {
        await navigator.share({files:[file],title:'小橘记账备份'})
        return
      } catch (error) {
        if (error.name === 'AbortError') return
        // 若系统分享不可用，改用浏览器的文件下载。
      }
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(file)
    a.download = file.name
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href),60000)
  } catch (err) {
    if (err.name !== 'AbortError') showError('file-error','无法导出备份，请检查文件存储权限后重试')
  }
})
on('import', () => $('file').click())
$('file').onchange = async () => {
  const file = $('file').files[0]
  if (!file || busy) return
  $('file').value = ''
  show('file-error',false)
  try {
    const list = readBackup(await file.text())
    if (list.some(r => r.date > today() || r.date < $('date').min)) throw new Error('备份中存在超出范围的日期')
    if (!list.length) throw new Error('这个备份没有账单')
    if (!await ask('恢复本机账本？',`文件中共有 ${list.length} 笔账单。将跳过已存在的记录，不会覆盖本机修改。`,'恢复')) return
    lock(true)
    const count = await merge(list)
    demo = false
    resetFilter()
    if (count) focusDate(list.sort(sort)[0].date)
    $('data').close()
    await load()
    toast(count ? `已恢复 ${count} 笔账单` : '所有账单都已存在')
  } catch (err) { showError('file-error',err.message) }
  finally { lock(false) }
}

function refresh() {
  if (document.hidden) return
  anchor = today()
  load()
}
document.addEventListener('visibilitychange', refresh)
window.addEventListener('pageshow', e => { if (e.persisted) refresh() })
window.addEventListener('focus', refresh)
setInterval(() => { if (anchor !== today()) refresh() },30000)
new ResizeObserver(() => {
  resizeTotals()
  if (chart === 'line') renderChart()
}).observe($('plot'))
window.addEventListener('resize', resizeTotals)
load()

if (navigator.standalone || matchMedia('(display-mode: standalone)').matches)
  set('install-info','离线可用时，断网也能查看和记录支出。如果清除了应用数据，请联网重新打开并从备份恢复。')
async function enableOffline() {
  const unavailable = () => set('offline-status','离线资源尚未就绪，请联网重新打开')
  if (!('serviceWorker' in navigator)) { unavailable(); return }
  const timer = setTimeout(unavailable,12000)
  try {
    const registration = await navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'})
    await navigator.serviceWorker.ready
    if (!registration.active) throw new Error('not active')
    clearTimeout(timer)
    set('offline-status','离线已就绪')
  } catch {
    clearTimeout(timer)
    unavailable()
  }
}
enableOffline()
