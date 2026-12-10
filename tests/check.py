from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 page=b.new_page(viewport={'width':1440,'height':900})
 page.goto('http://localhost:3000'); assert page.locator('.card').count()==5
 assert page.locator('.hero-photo img').evaluate('img=>img.complete && img.naturalWidth>0')
 page.get_by_role('button',name='Report an item').first.click()
 page.get_by_label('Item name').fill('Studio headphones')
 page.get_by_label('Description').fill('Black headphones')
 page.get_by_role('button',name='Continue').click()
 page.get_by_label('Location').fill('Central Library')
 page.get_by_label('Date',exact=True).fill('2026-12-09')
 page.get_by_label('Identifying detail').fill('Private engraving')
 page.get_by_role('button',name='Save report').click()
 assert 'Shared details' in page.locator('dialog').inner_text()
 page.get_by_role('button',name='View my reports').click()
 page.get_by_role('button',name='Mark as resolved').click()
 page.reload(); assert page.locator('.card').count()==5
 page.get_by_role('button',name='My reports').click()
 page.get_by_role('button',name='Reopen report').click()
 page.keyboard.press('Escape')
 page.locator('#query').fill('headphones');assert page.locator('.card').count()==2
 page.set_viewport_size({'width':375,'height':812})
 assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
 page.emulate_media(reduced_motion='reduce')
 assert page.locator('.hero').evaluate("e=>getComputedStyle(e,'::before').animationName")=='none'
 print('Passed archive, submission, matching, persistence, resolution, mobile width, and reduced motion checks.')
 b.close()
