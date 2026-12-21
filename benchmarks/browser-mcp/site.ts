import { createServer, type Server } from 'node:http'

/** The pages every browser in this benchmark opens: local, with no randomness and nothing from the network. */
const layout = (title: string, body: string, script = ''): string => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${title}</title><link rel="icon" href="data:,">
<style>body{font:16px/1.5 sans-serif;max-width:960px;margin:0 auto;padding:16px}nav a{margin-right:12px}td,th{padding:4px 10px;text-align:left}</style></head>
<body><header><nav aria-label="Main"><a href="/article">Help</a><a href="/orders">Orders</a><a href="/checkout">Checkout</a><a href="/cart">Cart</a></nav></header>
<main>${body}</main><footer><a href="/terms">Terms</a> <a href="/privacy">Privacy</a></footer>${script}</body></html>`

const topics = ['Delivery', 'Returns', 'Payment', 'Accounts', 'Sizing', 'Gift cards', 'Repairs', 'Wholesale']
const article = layout('Help centre', `<h1>Help centre</h1>${topics.map((topic, index) => `<section><h2>${topic}</h2>${[1, 2, 3].map(question => (
  `<p>${topic} question ${question}: most requests are settled within ${index + question + 1} working days. Write to the ${topic.toLowerCase()} team
with your order number, and keep the parcel until they answer. Some countries need a customs form, which the team sends you.</p>`
)).join('')}<p><a href="/contact/${index}">Contact the ${topic.toLowerCase()} team</a></p></section>`).join('')}`)

const orderStatus = (index: number): string => ['Paid', 'Shipped', 'Refunded', 'Pending'][index % 4]!
const orders = layout('Orders', `<h1>Orders</h1><table><thead><tr><th>Order</th><th>Customer</th><th>Total</th><th>Status</th><th>Action</th></tr></thead>
<tbody>${Array.from({ length: 200 }, (_, index) => `<tr><td>#${1000 + index}</td><td>Customer ${index + 1}</td><td>$${(index * 7) % 90 + 10}.00</td>
<td>${orderStatus(index)}</td><td><button type="button" aria-label="Open order ${1000 + index}">Open</button></td></tr>`).join('')}</tbody></table>
<p id="opened" role="status"></p>`, `<script>
document.querySelectorAll('button').forEach(button => button.addEventListener('click', () => {
  document.getElementById('opened').textContent = button.getAttribute('aria-label').replace('Open order', 'Opened order')
}))</script>`)

const checkout = layout('Checkout', `<h1>Checkout</h1><form id="form">
<p><label>Full name <input name="name" required></label></p><p><label>Email <input name="email" type="email" required></label></p>
<p><label>Address <input name="address" required></label></p>
<p><label>Country <select name="country"><option>Ukraine</option><option>Poland</option><option>Canada</option></select></label></p>
<p><label><input type="checkbox" name="terms" required> I accept the terms</label></p><button>Place order</button></form>
<p id="result" role="status"></p>`, `<script>
document.getElementById('form').addEventListener('submit', event => {
  event.preventDefault()
  const data = new FormData(event.target)
  document.getElementById('result').textContent = 'Order placed for ' + data.get('name') + ', ' + data.get('country')
})</script>`)

const cart = layout('Cart', `<h1>Cart</h1><p>2 items, $84.00</p><button type="button" id="apply">Apply coupon</button>
<p id="message" role="status"></p>`, `<script>
document.getElementById('apply').addEventListener('click', async () => {
  const response = await fetch('/api/coupon?code=SAVE10')
  const body = await response.json()
  document.getElementById('message').textContent = 'Discount: ' + body.discount.percent + '%'
})</script>`)

const pages: Record<string, string> = { '/article': article, '/orders': orders, '/checkout': checkout, '/cart': cart }

export async function startSite(): Promise<{ origin: string; server: Server }> {
  const server = createServer((request, response) => {
    const path = new URL(request.url ?? '/', 'http://localhost').pathname
    if (path === '/api/coupon') {
      response.writeHead(422, { 'content-type': 'application/json' })
      response.end('{"error":"coupon_expired","expiredAt":"2026-11-30"}')
      return
    }
    const page = pages[path]
    response.writeHead(page ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' })
    response.end(page ?? layout('Not found', '<h1>Not found</h1>'))
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('The site has no port')
  return { origin: `http://127.0.0.1:${address.port}`, server }
}
