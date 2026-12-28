// Prints the sample brochure pages to PDF. Run after editing fixtures/brochures/*.html.
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";

const directory = path.join(process.cwd(), "fixtures/brochures");
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
const page = await browser.newPage();
for (const name of ["northlight-house", "casa-miralta", "solenne-alpine"]) {
  await page.goto(pathToFileURL(path.join(directory, `${name}.html`)).href);
  await page.pdf({
    path: path.join(directory, `${name}.pdf`),
    preferCSSPageSize: true,
    printBackground: true,
  });
}
await browser.close();
