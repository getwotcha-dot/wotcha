import asyncio
from playwright.async_api import expect, async_playwright
import ui
from ui import *
async def go():
    async with async_playwright() as pw:
        b=await pw.chromium.launch(); z=await person(b,'zash')
        async def pickf(btn,x):
            async with z.expect_file_chooser() as f: await btn.click()
            await (await f.value).set_files(f'{H}test/pics/{x}.jpg')
        await B(z,"I've got an invite").click(); await z.fill('#j_code','ADMN-2345'); await B(z,'Next').click(); await z.fill('#j_email','zash@t.uk'); await z.fill('#j_pw','goodpass99'); await B(z,'Next').click(); await z.fill('#j_name','Zash'); await z.fill('[name=d]','5'); await z.fill('[name=m]','2'); await z.fill('[name=y]','1999'); await B(z,'Next').click(); await z.check('[name=agree]'); await B(z,'Join Wotcha').click()
        h=z.locator('#main h1'); await expect(h).to_have_text('You are'); await B(z,'Man',True).click(); await B(z,'Next').click(); await expect(h).to_have_text('Who do you want to meet?'); await B(z,'Next').click(); await expect(h).to_have_text('Where, and what for?'); await z.select_option('#p_city','Leeds'); await B(z,'Next').click(); await expect(h).to_have_text('What are you into?')
        for t in ['Coffee','Gaming','Gigs']: await B(z,t,True).click()
        await B(z,'Next').click(); await expect(h).to_have_text('Add photos of you'); await pickf(B(z,'Add a photo'),'liam1'); await expect(z.locator('.looks .st')).to_have_count(1); await shot(z,'70-setup-photo')
        old=sql('select path from app.photos'); await z.locator('.looks button').first.click(); await shot(z,'71-change'); assert await B(z,'Remove it').count()==0
        await pickf(B(z,'Change it',True),'kofi1'); await expect(z.locator('.toast')).to_contain_text('Changed'); new=sql('select path from app.photos'); assert new!=old and '\n' not in new,(old,new); print('files left',sql('select count(*) from storage.objects')); await shot(z,'72-changed')
        await B(z,'Next').click(); await expect(h).to_have_text('Say something'); await B(z,'Start meeting').click(); await z.locator('#tabs button',has_text='Me').last.click(); await B(z,'Photos').click()
        for i,x in enumerate(['maya1','maya2','zara1','yuki1','ama1']): await pickf(z.locator('.page button',has_text='Add a photo'),x); await expect(z.locator('.page .looks .st')).to_have_count(i+2)
        main=sql('select path from app.photos order by pos limit 1'); await z.locator('.page .looks button').first.click(); await pickf(B(z,'Change it',True),'liam1'); await expect(z.locator('.toast')).to_contain_text('Changed'); await expect(z.locator('.page .looks .st')).to_have_count(6); assert sql('select path from app.photos order by pos limit 1')!=main; print('photos',sql('select count(*) from app.photos'),'files',sql('select count(*) from storage.objects')); await shot(z,'73-six')
        await z.locator('.page .looks button').nth(2).click(); await B(z,'Make it the main').click(); await z.wait_for_timeout(400); await z.locator('.page .looks button').nth(3).click(); await B(z,'Remove it').click(); await expect(z.locator('.page .looks .st')).to_have_count(5); await b.close(); print('PROBLEMS',errs)
asyncio.run(go())
