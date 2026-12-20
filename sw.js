// 仅缓存当前版本的程序文件。账目保存在 IndexedDB，绝不写入网络请求。
const version = 'xiaojubook-shell-3'
const files = [
  './','./styles.css','./app.js','./icons.js','./ledger.js','./charts.js',
  './mark.svg','./orange.svg','./book.svg','./apple-touch-icon.png',
  './icon-192.png','./icon-512.png','./manifest.webmanifest'
]
const urls = files.map(file => new URL(file, self.registration.scope).href)
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(version)
  await Promise.all(urls.map(async url => {
    const response = await fetch(url, {cache:'reload',credentials:'same-origin', redirect:'error'})
    if (!response.ok || (url !== urls[0] && response.headers.get('Content-Type')?.includes('text/html')))
      throw new Error('无法缓存程序资源')
    if (url === urls[0] && !(await response.clone().text()).includes('id="editor-title"'))
      throw new Error('无法缓存账本页面')
    await cache.put(url,response)
  }))
  await self.skipWaiting()
})()))
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const name of await caches.keys()) {
    if (name.startsWith('xiaojubook-shell-') && name !== version) await caches.delete(name)
  }
  await self.clients.claim()
})()))
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return
  const url = new URL(event.request.url)
  // 身份验证、跳转和带参数的链接交给浏览器。
  if (url.search) return
  const key = url.href === new URL('./index.html',self.registration.scope).href ? urls[0] : url.href
  if (!urls.includes(key)) return
  event.respondWith((async () => {
    const cache = await caches.open(version)
    return (await cache.match(key,{ignoreVary:true})) || fetch(event.request)
  })())
})
