import { devices, expect, test } from "@playwright/test";

const { defaultBrowserType: _, ...phone } = devices["Pixel 7"]!;
test.use(phone);

for (const path of [
  "/counter-vanilla/master.html",
  "/counter-react/index.html",
  "/counter-vue/index.html",
  "/accelerometer-3d/index.html",
  "/how-it-works/index.html",
]) {
  test(`${path} draws its QR code on Android`, async ({ page }) => {
    await page.goto(path);
    // The image is named after the url it encodes. `includeHidden` still finds it
    // behind a modal dialog, which makes the rest of the page inert.
    const qrcode = page.getByRole("img", {
      name: /^http/,
      includeHidden: true,
    });
    await expect(qrcode).toBeVisible();

    /** Share of the image's pixels that are dark, 0 when it has none. */
    const readDarkShare = () =>
      qrcode.evaluate((img: HTMLImageElement) => {
        const { naturalWidth: width, naturalHeight: height } = img;
        if (!width || !height) return 0;
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d")!;
        context.drawImage(img, 0, 0);
        const { data } = context.getImageData(0, 0, width, height);
        let dark = 0;
        for (let i = 0; i < data.length; i += 4) {
          // Dark modules are #900000 and light ones white, so green tells them apart.
          if (data[i + 3]! > 127 && data[i + 1]! < 128) dark += 1;
        }
        return dark / (width * height);
      });
    // A QR code is masked to be about half dark.
    await expect.poll(readDarkShare).toBeGreaterThan(0.35);
    expect(await readDarkShare()).toBeLessThan(0.65);
  });
}
