
const { chromium } = require("playwright");
const readline = require("readline");
const fs = require("fs");
const path = require("path");

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

const ask = (q) =>
  new Promise(resolve => rl.question(q, resolve));

const sleep = ms =>
  new Promise(resolve => setTimeout(resolve, ms));

async function saveDebug(page, output, name) {
  await page.screenshot({
    path: path.join(output, name),
    timeout: 60000,
    animations: "disabled"
  }).catch(() => {});
}

// Pakistani local number ko international format mein convert
function normalizeNumber(value) {
  let number = value.replace(/\D/g, "");

  if (number.startsWith("0")) {
    number = "92" + number.slice(1);
  }

  return number;
}

// Viewer mein bari image identify karna
async function getViewerImage(page) {
  const index = await page.evaluate(() => {
    const images = [
      ...document.querySelectorAll(
        'img[draggable="true"][src^="blob:"]'
      )
    ];

    const candidates = images
      .map((img, index) => {
        const rect = img.getBoundingClientRect();

        return {
          index,
          width: rect.width,
          height: rect.height,
          area: rect.width * rect.height,
          visible:
            rect.width > 0 &&
            rect.height > 0 &&
            getComputedStyle(img).visibility !== "hidden"
        };
      })
      .filter(item =>
        item.visible &&
        Math.max(item.width, item.height) > 450 &&
        Math.min(item.width, item.height) > 200
      )
      .sort((a, b) => b.area - a.area);

    return candidates.length ? candidates[0].index : -1;
  });

  if (index === -1) return null;

  return page.locator(
    'img[draggable="true"][src^="blob:"]'
  ).nth(index);
}

// Viewer image ka current URL
async function getViewerSrc(page) {
  const image = await getViewerImage(page);

  if (!image) return null;

  return image.getAttribute("src");
}

// Viewer image ka screenshot
async function savePhotoScreenshot(page, output, number) {
  const image = await getViewerImage(page);

  if (!image) {
    throw new Error("Bari photo viewer mein nahi mili.");
  }

  const filename = path.join(
    output,
    `photo-${String(number).padStart(3, "0")}.png`
  );

  await image.screenshot({
    path: filename,
    timeout: 60000,
    animations: "disabled"
  });

  console.log(
    `Screenshot saved: photo-${String(number).padStart(3, "0")}.png`
  );
}

// Contact ya group number se open
async function openChatByNumber(page, number) {
  await page.goto(`https://web.whatsapp.com/send?phone=${number}`, {
    waitUntil: "domcontentloaded",
    timeout: 60000
  });

  console.log("Chat load hone ka intezar...");

  // Chat ka message input visible hone ka wait
  // Starting chat popup ko foran error nahi samjhega
  await page.locator(
    '#main footer [contenteditable="true"]'
  ).first().waitFor({
    state: "visible",
    timeout: 120000
  });

  await sleep(2000);

  console.log("Chat successfully opened.");
}

// Naam se chat open
async function openChatByName(page, name) {
  const search = page.locator(
    '#side [contenteditable="true"]'
  ).first();

  await search.waitFor({
    state: "visible",
    timeout: 30000
  });

  await search.click();
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Backspace");
  await page.keyboard.type(name, { delay: 80 });

  await sleep(2500);

  const result = page
    .locator("#pane-side")
    .getByText(name, { exact: false })
    .first();

  await result.waitFor({
    state: "visible",
    timeout: 15000
  });

  await result.click();

  await page.waitForSelector("#main", {
    timeout: 30000
  });

  await sleep(2000);
}

// Contact info open karna
async function openContactInfo(page) {
  const button = page.locator(
    '[data-testid="conversation-info-header-button"]'
  );

  await button.waitFor({
    state: "visible",
    timeout: 20000
  });

  await button.click();

  await sleep(2000);

  console.log("Contact Info opened.");
}

// Media gallery open karna
async function openMediaGallery(page) {
  const mediaOption = page.getByText(
    "Media, links and docs",
    { exact: true }
  ).last();

  await mediaOption.waitFor({
    state: "visible",
    timeout: 20000
  });

  await mediaOption.click();

  await sleep(2000);

  // Media tab identify karna
  const mediaTab = page.getByText(
    "Media",
    { exact: true }
  ).last();

  if (await mediaTab.isVisible().catch(() => false)) {
    await mediaTab.click();
  }

  await sleep(3000);

  console.log("Media gallery opened.");
}

// Gallery ki pehli visible photo
async function getFirstGalleryPhoto(page) {
  const images = page.locator(
    'img[draggable="true"][src^="blob:"]'
  );

  const count = await images.count();

  for (let i = 0; i < count; i++) {
    const image = images.nth(i);

    if (!(await image.isVisible().catch(() => false))) {
      continue;
    }

    const box = await image.boundingBox().catch(() => null);

    if (!box) continue;

    if (box.width < 80 || box.height < 80) {
      continue;
    }

    return image;
  }

  return null;
}

// Next arrow click
async function clickNext(page) {
  try {
    await page.keyboard.press("ArrowLeft");
    return true;
  } catch (error) {
    return false;
  }
}

async function main() {
  const target = (
    await ask("WhatsApp number YA chat/group ka naam: ")
  ).trim();

  const isNumber = /^\+?[\d\s()-]{8,}$/.test(target);

  const number = isNumber
    ? normalizeNumber(target)
    : "";

  const quantityInput = (
    await ask("Photos kitni chahiye? (1 / 5 / 10 / 20 / all): ")
  ).trim().toLowerCase();

  const limit = quantityInput === "all"
    ? Infinity
    : Number(quantityInput);

  if (
    !target ||
    (!Number.isInteger(limit) && limit !== Infinity) ||
    limit < 1
  ) {
    console.log("Invalid input ya quantity.");
    rl.close();
    return;
  }

  const start = (
    await ask("Start ke liye START likhein: ")
  ).trim().toUpperCase();

  rl.close();

  if (start !== "START") {
    console.log("Cancelled.");
    return;
  }

  const folderName = isNumber
    ? number
    : target.replace(/[^\w\u0600-\u06FF-]+/g, "_").slice(0, 40);

  const output = path.join(
    __dirname,
    "screenshots",
    folderName
  );

  fs.mkdirSync(output, { recursive: true });

  const context = await chromium.launchPersistentContext(
    path.join(__dirname, "wa-profile"),
    {
      headless: false,
      viewport: {
        width: 1366,
        height: 900
      },
      args: [
        "--disable-blink-features=AutomationControlled"
      ]
    }
  );

  const page = context.pages()[0] || await context.newPage();

  page.setDefaultTimeout(20000);

  try {
    console.log("\nWhatsApp Web opening...");

    await page.goto("https://web.whatsapp.com/", {
      waitUntil: "domcontentloaded",
      timeout: 60000
    });

    console.log("WhatsApp messages download hone ka intezar...");
    console.log("Maximum wait: 5 minutes");

    await page.waitForFunction(() => {
      const side = document.querySelector("#side");

      return (
        side &&
        side.getBoundingClientRect().height > 0
      );
    }, null, { timeout: 300000 });

    console.log("WhatsApp interface ready.");

    await sleep(3000);

    if (isNumber) {
      console.log("Chat opening by number...");
      await openChatByNumber(page, number);
    } else {
      console.log("Chat opening by name...");
      await openChatByName(page, target);
    }

    console.log("Chat opened.");

    await openContactInfo(page);
    await openMediaGallery(page);

    await saveDebug(page, output, "media-gallery-debug.png");

    // First photo open
    const firstPhoto = await getFirstGalleryPhoto(page);

    if (!firstPhoto) {
      throw new Error(
        "Gallery mein koi visible photo nahi mili."
      );
    }

    await firstPhoto.click();

    await page.waitForFunction(() => {
      return [...document.querySelectorAll("img")].some(img => {
        if (!img.src.startsWith("blob:")) return false;

        const rect = img.getBoundingClientRect();

        return (
          Math.max(rect.width, rect.height) > 450 &&
          Math.min(rect.width, rect.height) > 200
        );
      });
    }, null, { timeout: 15000 });

    await sleep(1000);

    console.log("\nPhoto viewer opened.");

    let saved = 0;
    const seen = new Set();

    while (saved < limit) {
      const currentSrc = await getViewerSrc(page);

      if (!currentSrc) {
        console.log("Viewer image nahi mili. Process stopped.");
        break;
      }

      if (seen.has(currentSrc)) {
        console.log("Duplicate photo detected. Stopping.");
        break;
      }

      seen.add(currentSrc);

      saved++;

      await savePhotoScreenshot(page, output, saved);

      if (saved >= limit) break;

      const moved = await clickNext(page);

      if (!moved) {
        console.log("Next arrow nahi mila. Last photo ho sakti hai.");
        break;
      }

      // Agli image load hone ka intezar
      await page.waitForFunction((oldSrc) => {
        const images = [...document.querySelectorAll(
          'img[draggable="true"][src^="blob:"]'
        )];

        return images.some(img => {
          const rect = img.getBoundingClientRect();

          return (
            Math.max(rect.width, rect.height) > 450 &&
            Math.min(rect.width, rect.height) > 200 &&
            img.src !== oldSrc
          );
        });
      }, currentSrc, { timeout: 12000 }).catch(() => {});

      await sleep(800);
    }

    console.log("\n==============================");
    console.log("Process completed.");
    console.log(`Screenshots saved: ${saved}`);
    console.log(`Folder: ${output}`);
    console.log("==============================");

    await page.keyboard.press("Escape").catch(() => {});
    await context.close();

  } catch (error) {
    console.log("\nERROR:", error.message);

    await saveDebug(page, output, "debug-error.png");

    console.log("Debug screenshot saved.");
    console.log("Browser khula rehne dein jab tak debug check na ho.");

    // Error par browser close nahi kar rahe
  }
}

main().catch(error => {
  console.error("Fatal error:", error);
});

