import {test,expect} from "@playwright/test";
test.use({reducedMotion:"reduce"});
test("video settings, batch job and cancellation", async({page},info)=>{
 await page.goto("/?studio=video");
 await page.getByRole("button",{name:"Quick File Tools",exact:true}).click();
 await page.getByLabel("Choose files",{exact:true}).click();
 await expect(page.getByText(/1920×1080/)).toBeVisible();
 await page.getByLabel("Container").selectOption("mov");
 await page.getByLabel("Height · px").selectOption("720");
 await page.getByLabel("Length · 0 to end").fill("15");
 await expect(page.getByText(/Target size/)).toBeVisible();
 await page.locator(".file-tools .results").first().evaluate(e=>e.scrollTop=0);
 await page.locator(".notch").screenshot({path:info.outputPath("video.png")});
 await page.getByLabel("Run operation").click();
 await expect(page.getByText(/Video studio · running/)).toBeVisible();
 await page.getByRole("button",{name:/Cancel processing|Cancel job|^Cancel$/}).first().click();
 await expect(page.getByText(/Video studio · cancelled/)).toBeVisible();
});
