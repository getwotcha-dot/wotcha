import asyncio, base64
from playwright.async_api import async_playwright
F=base64.b64encode(open('/home/claude/wotcha/static/fonts/gabarito.woff2','rb').read()).decode()
def page(s,r,k,bg=True): return f"<style>@font-face{{font-family:G;src:url(data:font/woff2;base64,{F});font-weight:400 900}}*{{margin:0}}body{{width:{s}px;height:{s}px;background:transparent}}div{{width:100%;height:100%;border-radius:{r}px;{'background:linear-gradient(150deg,#a14a63,#6d1a35 45%,#26242b);' if bg else ''}color:#fff;display:grid;place-items:center;font:900 {k}px/1 G;letter-spacing:-.05em}}span{{transform:translateY(-3%) rotate(-6deg)}}</style><div><span>W</span></div>"
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch()
        for n,s,r,k,bg in [('icon-192',192,42,140,1),('icon-512',512,112,372,1),('icon-mask',512,0,290,1),('store-icon',512,0,372,1),('fore',432,0,190,0),('legacy',192,42,140,1)]:
            pg=await b.new_page(viewport={'width':s,'height':s}); await pg.set_content(page(s,r,k,bg)); await pg.evaluate('document.fonts.ready'); await pg.wait_for_timeout(200)
            await pg.screenshot(path=('/home/claude/wotcha/static/img/' if n.startswith('icon') else '/home/claude/wotcha/art/')+n+'.png',omit_background=True)
        await b.close()
asyncio.run(main())
