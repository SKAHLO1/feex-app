"""Read-only smoke test against the local npm run start:sandbox server."""
import subprocess
import json
import os
from playwright.sync_api import sync_playwright

def check():
    url = "http://127.0.0.1:3000/workspace"
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROME"))
        page = browser.new_page()
        page.set_default_timeout(15000)
        page.goto(url, timeout=90000)  # Allow the first development compilation.
        assert page.url == url
        print("PASS local workspace loaded")
        for width in (1280, 390):
            page.set_viewport_size({"width":width,"height":850})
            page.get_by_role("button",name="Continue with Google").wait_for()
            page.get_by_role("button",name="Sign up").click()
            page.get_by_role("button",name="Create account").wait_for()
            assert page.locator("[name=password]").get_attribute("autocomplete")=="new-password"
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            page.get_by_role("button",name="Sign in",exact=True).click()
        print("PASS Google button and signup form at desktop and mobile widths")
        email, password = json.loads(subprocess.check_output([
            "node", "--env-file=.env", "-e",
            "console.log(JSON.stringify([process.env.FEEX_TEST_EMAIL,process.env.FEEX_TEST_PASSWORD]))"
        ]))
        page.locator("[name=email]").fill(email)
        page.locator("[name=password]").fill(password)
        def label(name):
            return page.get_by_text(name, exact=True)
        label("Sign in").click()
        label("Vibed sandbox · Test cards only").wait_for()
        print("PASS sandbox UI login")
        if os.getenv("FEEX_EXPECT_SLOT"):
            label("Wallet").click()
            label("Verified in slot "+os.environ["FEEX_EXPECT_SLOT"]).wait_for()
            history=page.request.get("http://127.0.0.1:3000/api/v1/workspace/receipts")
            assert history.ok
            assert any(str(receipt["slot"])==os.environ["FEEX_EXPECT_SLOT"] for receipt in history.json())
            if os.getenv("FEEX_EXPECT_USDC"):
                label(os.environ["FEEX_EXPECT_USDC"]+" USDC").wait_for()
            assert label("Verify on Devnet").count()==0
            for width in (1280,390):
                page.set_viewport_size({"width":width,"height":900})
                button=page.get_by_role("button",name="Prepare transfer")
                assert button.evaluate("""b=>{
                    const s=getComputedStyle(b),bounds=b.getBoundingClientRect();
                    const icon=b.querySelector("svg").getBoundingClientRect();
                    return s.alignItems==='center' && s.justifyContent==='center'
                        && Math.abs(icon.y+icon.height/2-bounds.y-bounds.height/2)<1
                        && bounds.height >= (innerWidth<500?44:40)
                        && document.documentElement.scrollWidth<=innerWidth
                }""")
                if os.getenv("FEEX_CHECK_LAYOUT"):
                    page.locator(".wallet-layout").screenshot(path=f".feex-data-wallet-{width}.png")
            print("PASS saved receipt and button alignment at 1280 and 390px")
        label("Cases").click()
        label("Recovery · Open").first.wait_for()
        assert label("Simulate payment").count() == 0
        assert label("Refresh provider status").count() >= 1
        print("PASS persisted case with refresh and no duplicate payment action")
        label("Sign out").click()
        label("Sign in").wait_for()
        print("PASS logout")
        browser.close()

if __name__ == "__main__":
    try:
        check()
    except Exception as err:
        print("Failed", type(err).__name__, "at line", err.__traceback__.tb_next.tb_lineno)
        raise SystemExit(1)
