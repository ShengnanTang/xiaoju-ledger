// 横轴为本地日历日期。图表和明细共用同一个时间区间。
import { categories } from './ledger.js'
import { icon } from './icons.js'

const names = ['Utensils','BusFront','ShoppingBag','House','Gamepad2','HeartPulse','BookOpen','Ellipsis']
const colors = ['#d77822','#307eb2','#c0587b','#218469','#8264bc','#bc534b','#3d828b','#576878']
export function badge(category) {
  const i = categories.indexOf(category)
  return `<span class="avatar" style="--tint:${colors[i]}16;--fg:${colors[i]}">${icon(names[i])}</span>`
}

export function categoryChart(node, rows, total, cash, muted, select) {
  node.replaceChildren()
  if (!rows.length) {
    node.innerHTML = `<div class="empty">${icon('ChartPie')}<span>这个时段还没有分类支出</span></div>`
    return
  }
  const sums = categories.map((category,i) => ({
    category, i, cents: rows.reduce((n,r) => n + (r.category === category ? r.cents : 0),0)
  })).filter(r => r.cents).sort((a,b) => b.cents - a.cents)
  for (const {category,i,cents} of sums) {
    const percent = cents / total * 100
    const btn = document.createElement('button')
    btn.className = 'category-row'
    btn.innerHTML = `<div class="cat-label"><span class="category-label" style="color:${colors[i]}">${icon(names[i])}${category}</span><b>${cash(cents)} <small>${muted ? '••' : percent.toFixed(1) + '%'}</small></b></div><div class="cat-bar"><span style="width:${muted ? 100 : percent}%;background:${colors[i]}"></span></div>`
    btn.onclick = () => select(category)
    node.append(btn)
  }
}

const tiny = x => x >= 1e8 ? +(x / 1e8).toFixed(2) + '亿' : x >= 1e4 ? +(x / 1e4).toFixed(2) + '万' : String(+x.toFixed(2))
function stepFor(yuan) {
  if (!yuan) return 25
  const min = Math.max(.01, yuan / 4)
  const scale = Math.pow(10, Math.floor(Math.log10(min)))
  return Math.max(.01,Math.ceil(([1,1.5,2,2.5,3,4,5,6,8,10].find(n => n * scale >= min) || 10) * scale * 100 - 1e-7) / 100)
}

export function lineChart(node, rows, range, kind, cash, muted) {
  const W = node.clientWidth, H = node.clientHeight
  if (!W || !H) return
  if (muted) {
    node.innerHTML = `<div class="empty" style="min-height:100%">${icon('EyeOff')}<span>金额已隐藏</span></div>`
    return
  }
  const annual = kind === 'year'
  const amounts = new Map()
  const key = date => date.slice(0, annual ? 7 : 10)
  for (const {date,cents} of rows) amounts.set(key(date),(amounts.get(key(date)) || 0) + cents)
  const values = range.buckets.map(b => amounts.get(key(b.start)) || 0)
  const count = values.length
  const step = stepFor(Math.max(...values) / 100)
  const left = Math.max(34, tiny(4 * step).length * 8 + 13)
  const right = W - 19, bottom = H - 32, top = 20
  const dx = (right - left) / (count - 1)
  const x = i => +(left + i * dx).toFixed(2)
  const y = v => +(bottom - (bottom - top) * v / (4 * step * 100)).toFixed(2)
  const coords = values.map((v,i) => [x(i),y(v)])
  let line = `M${coords[0]}`
  for (let i = 1; i < count; i++) {
    const a = coords[i - 1], b = coords[i]
    const bend = (b[0] - a[0]) * .36
    line += ` C${a[0]+bend} ${a[1]}, ${b[0]-bend} ${b[1]}, ${b}`
  }
  const grid = [0,1,2,3,4].map(n => {
    const v = step * n, py = y(v * 100)
    return `<path d="M${left} ${py}H${right}" stroke="#dfe8e4" stroke-dasharray="4 5"/><text x="${left-12}" y="${py + 4}" text-anchor="end">${tiny(v)}</text>`
  }).join('')
  const points = coords.map(([cx,cy],i) => `<circle cx="${cx}" cy="${cy}" r="${kind === 'month' ? 2.4 : 4.3}" stroke="#19a579" stroke-width="${kind === 'month' ? 1.5 : 2.5}" fill="white"/>`).join('')
  const labels = range.buckets.map(({start}) => {
    const [,m,d] = start.split('-').map(Number)
    return annual ? m + '月' : m + '/' + d
  })
  const gap = annual ? 34 : 39
  const ticks = Math.floor((count - 1) / Math.ceil(gap / dx)) + 1
  const text = Array.from({length:ticks},(_,j) => {
    const i = Math.round(j * (count-1) / (ticks-1))
    return `<text x="${x(i)}" y="${H-5}" text-anchor="middle">${labels[i]}</text>`
  }).join('')
  node.innerHTML = `<svg aria-hidden="true" viewBox="0 0 ${W} ${H}">
    <defs><linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#56d1a5" stop-opacity=".3"/><stop offset="1" stop-color="#56d1a5" stop-opacity=".025"/></linearGradient></defs>
    ${grid}<path d="${line} L${right} ${bottom} H${left} Z" fill="url(#shade)"/>
    <path d="${line}" fill="none" stroke="#19a579" stroke-width="2.7" stroke-linecap="round"/>${points}${text}
    </svg><div class="hits" role="group" aria-label="${annual ? '每月' : '每天'}支出"></div><div id="tip" hidden></div>`
  const hits = node.querySelector('.hits'), tip = node.querySelector('#tip')
  Object.assign(hits.style,{left: (left - dx / 2) + 'px',width: count * dx + 'px',top:'0',bottom:'0'})
  // 让首尾数据点保留完整触摸区域，裁掉超出图表的部分。
  node.style.overflow = 'hidden'
  function hide() {
    tip.hidden = true
    hits.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed','false')
  }
  for (let i=0;i<count;i++) {
    const btn = document.createElement('button')
    const label = labels[i] + '  ' + cash(values[i])
    btn.setAttribute('aria-label',label)
    btn.setAttribute('aria-pressed','false')
    function show() {
      hide()
      btn.setAttribute('aria-pressed','true')
      tip.textContent = label
      tip.hidden = false
      const margin = tip.offsetWidth / 2 + 1
      tip.style.left = Math.max(margin, Math.min(W - margin,x(i))) + 'px'
      tip.style.top = Math.max(0, coords[i][1] - 47) + 'px'
    }
    btn.onpointerenter = e => { if (e.pointerType === 'mouse') show() }
    btn.onfocus = show
    btn.onblur = hide
    btn.onclick = show
    hits.append(btn)
  }
  hits.onpointerleave = e => { if (e.pointerType === 'mouse') hide() }
}
