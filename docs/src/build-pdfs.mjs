import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const docsDir = path.resolve(import.meta.dirname, '..');
const srcDir = path.join(docsDir, 'src');
const projectRoot = path.resolve(docsDir, '..');

// Resolve playwright from ELECRONDB/node_modules
const require = createRequire(path.join(projectRoot, 'package.json'));
const { chromium } = require('playwright');

// ---------------------------------------------------------------------------
// 1. Minimal PDF Parser (supports standard objects + /ObjStm)
// ---------------------------------------------------------------------------
function parsePdfObjects(buf) {
  const str = buf.toString('latin1');
  const objects = new Map();

  // Match indirect objects: "<num> <gen> obj ... endobj"
  // Use index scanning so binary stream lengths don't get mangled
  const objRe = /(\d+)\s+(\d+)\s+obj\b/g;
  let m;
  while ((m = objRe.exec(str)) !== null) {
    const id = Number(m[1]);
    const bodyStart = m.index + m[0].length;
    const endIdx = str.indexOf('endobj', bodyStart);
    if (endIdx < 0) continue;
    const raw = str.slice(bodyStart, endIdx);
    objects.set(id, raw);

    // If Object Stream (/Type /ObjStm), decompress embedded objects too
    if (/\/Type\s*\/ObjStm\b/.test(raw)) {
      const streamIdx = raw.indexOf('stream');
      const endStreamIdx = raw.lastIndexOf('endstream');
      if (streamIdx >= 0 && endStreamIdx > streamIdx) {
        let sStart = streamIdx + 'stream'.length;
        if (raw[sStart] === '\r') sStart++;
        if (raw[sStart] === '\n') sStart++;
        let sEnd = endStreamIdx;
        if (raw[sEnd - 1] === '\n') sEnd--;
        if (raw[sEnd - 1] === '\r') sEnd--;

        const absStart = bodyStart + sStart;
        const absEnd = bodyStart + sEnd;
        const slice = buf.subarray(absStart, absEnd);
        try {
          const decoded = /\/FlateDecode/.test(raw)
            ? zlib.inflateSync(slice).toString('latin1')
            : slice.toString('latin1');
          const firstMatch = raw.match(/\/First\s+(\d+)/);
          const nMatch = raw.match(/\/N\s+(\d+)/);
          if (firstMatch && nMatch) {
            const first = Number(firstMatch[1]);
            const n = Number(nMatch[1]);
            const headerNums = decoded.slice(0, first).trim().split(/\s+/).map(Number);
            for (let i = 0; i < n; i++) {
              const subId = headerNums[i * 2];
              const offset = first + headerNums[i * 2 + 1];
              const nextOffset = i + 1 < n ? first + headerNums[(i + 1) * 2 + 1] : decoded.length;
              objects.set(subId, decoded.slice(offset, nextOffset));
            }
          }
        } catch {
          // Ignore malformed stream if any
        }
      }
    }
  }

  // Root / Catalog ID
  const rootMatch = str.match(/\/Root\s+(\d+)\s+0\s+R/);
  const rootId = rootMatch ? Number(rootMatch[1]) : null;
  return { objects, rootId };
}

function getOrderedLeafPages(objects, rootId) {
  const catalog = objects.get(rootId) || '';
  const pagesMatch = catalog.match(/\/Pages\s+(\d+)\s+0\s+R/);
  if (!pagesMatch) throw new Error('Could not locate /Pages in PDF catalog');
  const pagesRootId = Number(pagesMatch[1]);

  const orderedPageIds = [];
  function walkPages(nodeId) {
    const body = objects.get(nodeId) || '';
    if (/\/Type\s*\/Page\b(?!s)/.test(body)) {
      orderedPageIds.push(nodeId);
      return;
    }
    const kidsMatch = body.match(/\/Kids\s*\[([\s\S]*?)\]/);
    if (kidsMatch) {
      for (const ref of kidsMatch[1].matchAll(/(\d+)\s+0\s+R/g)) {
        walkPages(Number(ref[1]));
      }
    }
  }
  walkPages(pagesRootId);
  return orderedPageIds;
}

function extractPdfDestsAndLinks(buf) {
  const { objects, rootId } = parsePdfObjects(buf);
  const pageIds = getOrderedLeafPages(objects, rootId);
  const pageNumById = new Map(pageIds.map((id, idx) => [id, idx + 1]));

  const catalog = objects.get(rootId) || '';
  const destPageMap = new Map();

  // Case 1: /Dests dictionary on Catalog
  const destsRef = catalog.match(/\/Dests\s+(\d+)\s+0\s+R/);
  if (destsRef) {
    const destObj = objects.get(Number(destsRef[1])) || '';
    for (const m of destObj.matchAll(/\/([A-Za-z0-9_.-]+)\s*\[\s*(\d+)\s+0\s+R/g)) {
      const pageNum = pageNumById.get(Number(m[2]));
      if (pageNum) destPageMap.set(m[1], pageNum);
    }
  }

  // Case 2: /Names -> /Dests tree on Catalog (modern Skia/Chromium often uses Name tree!)
  const namesRef = catalog.match(/\/Names\s+(\d+)\s+0\s+R/);
  function walkNameTree(nodeId) {
    const body = objects.get(nodeId) || '';
    const kidsM = body.match(/\/Kids\s*\[([\s\S]*?)\]/);
    if (kidsM) {
      for (const k of kidsM[1].matchAll(/(\d+)\s+0\s+R/g)) walkNameTree(Number(k[1]));
    }
    const namesM = body.match(/\/Names\s*\[([\s\S]*)\]/);
    if (namesM) {
      // Entries can be (sec-1) 12 0 R OR (sec-1) [5 0 R /XYZ ...]
      const raw = namesM[1];
      for (const m of raw.matchAll(/\(([^)]+)\)\s*(?:\[\s*(\d+)\s+0\s+R|(\d+)\s+0\s+R)/g)) {
        const name = m[1];
        if (m[2]) {
          const pNum = pageNumById.get(Number(m[2]));
          if (pNum) destPageMap.set(name, pNum);
        } else if (m[3]) {
          const destTarget = objects.get(Number(m[3])) || '';
          const pMatch = destTarget.match(/\[\s*(\d+)\s+0\s+R/);
          if (pMatch) {
            const pNum = pageNumById.get(Number(pMatch[1]));
            if (pNum) destPageMap.set(name, pNum);
          }
        }
      }
    }
  }
  if (namesRef) {
    const namesDict = objects.get(Number(namesRef[1])) || '';
    const destsTreeRef = namesDict.match(/\/Dests\s+(\d+)\s+0\s+R/);
    if (destsTreeRef) walkNameTree(Number(destsTreeRef[1]));
  }

  // Collect Link annotations across pages
  const linkTargets = [];
  for (const pageId of pageIds) {
    const pBody = objects.get(pageId) || '';
    const annotsM = pBody.match(/\/Annots\s*\[([\s\S]*?)\]/);
    if (!annotsM) continue;
    for (const ref of annotsM[1].matchAll(/(\d+)\s+0\s+R/g)) {
      const aBody = objects.get(Number(ref[1])) || '';
      if (!/\/Subtype\s*\/Link/.test(aBody)) continue;
      const dMatch = aBody.match(/\/Dest\s*(?:\/([A-Za-z0-9_.-]+)|\(([^)]+)\))/);
      if (dMatch) {
        linkTargets.push(dMatch[1] || dMatch[2]);
      }
    }
  }

  return { pageCount: pageIds.length, destPageMap, linkTargets };
}

// ---------------------------------------------------------------------------
// 2. Content & Security Linters
// ---------------------------------------------------------------------------
function lintUserGuide(html) {
  const visible = html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z]+;/gi, ' ');

  const forbidden = [
    /\bsrc\//i,
    /\.tsx?\b/i,
    /\.sql\b/i,
    /\/api\//i,
    /\bmiddleware\b/i,
    /\bapp_users\b/i,
    /\baudit_log\b/i,
    /\bPRICEHIST\b/,
    /\bSALESDETAIL\b/,
    /\bJOBHISTORY\b/,
    /\bR-0\d\b/,
    /\bVARCHAR\b/i,
    /\bNUMERIC\b/i,
    /\bPostgreSQL\b/i,
    /\bSQLite\b/i,
    /\bSupabase\b/i,
    /\bNext\.js\b/i,
    /\bTailwind\b/i,
    /\b3NF\b/i,
    /\bcommit\s+[0-9a-f]{6,}/i,
    /\bSELECT\s+\*|\bWHERE\s+is_deleted\b/i,
    /\bis_deleted\b/i,
    /@gmail\.com/i,
    /@neu\.edu\.ph/i,
    /postgres(?:ql)?:\/\//i,
    /eyJ[A-Za-z0-9_-]{10,}/,
  ];

  const violations = [];
  for (const re of forbidden) {
    const m = visible.match(re);
    if (m) violations.push(`Matched ${re}: "${m[0]}"`);
  }
  return violations;
}

function lintNoSecrets(html, label) {
  const bad = [
    { re: /postgres(?:ql)?:\/\/[^\s<"']+/i, msg: 'Postgres URI leaked' },
    { re: /eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{10,}/, msg: 'JWT secret/key leaked' },
    { re: /@gmail\.com/i, msg: 'Personal Gmail leaked' },
    { re: /@neu\.edu\.ph/i, msg: 'Personal NEU email leaked' },
    { re: /sb_publishable_|sbp_[a-zA-Z0-9]{15,}/, msg: 'Supabase token leaked' },
  ];
  const errs = [];
  for (const b of bad) {
    const m = html.match(b.re);
    if (m) errs.push(`[${label}] ${b.msg}: ${m[0]}`);
  }
  return errs;
}

// ---------------------------------------------------------------------------
// 3. Build Driver
// ---------------------------------------------------------------------------
async function main() {
  const userGuideHtmlPath = path.join(srcDir, 'user-guide.html');
  const techRefHtmlPath = path.join(srcDir, 'technical-reference.html');
  const userGuidePdfPath = path.join(docsDir, 'ElectronDB_User_Guide.pdf');
  const techRefPdfPath = path.join(docsDir, 'ElectronDB_Technical_Reference.pdf');

  const ugHtml = fs.readFileSync(userGuideHtmlPath, 'utf8');
  let trHtml = fs.readFileSync(techRefHtmlPath, 'utf8');

  const ugViolations = lintUserGuide(ugHtml);
  const secErrors = [...lintNoSecrets(ugHtml, 'user-guide.html'), ...lintNoSecrets(trHtml, 'technical-reference.html')];

  console.log('--- LINT REPORT ---');
  console.log(`User Guide rule leaks: ${ugViolations.length}`);
  if (ugViolations.length) ugViolations.forEach(v => console.log('  LEAK:', v));
  console.log(`Security leaks: ${secErrors.length}`);
  if (secErrors.length) secErrors.forEach(e => console.log('  SEC:', e));
  if (ugViolations.length || secErrors.length) {
    process.exitCode = 1;
    throw new Error('Aborting due to lint/security violations');
  }

  const browser = await chromium.launch();
  try {
    const context = await browser.newContext();
    const page = await context.newPage();

    // --- PDF 1: ElectronDB_User_Guide.pdf ---
    await page.goto(pathToFileURL(userGuideHtmlPath).href, { waitUntil: 'networkidle' });
    // Verify all <img> loaded completely
    const brokenImgs = await page.evaluate(() =>
      Array.from(document.querySelectorAll('img')).filter(img => !img.complete || img.naturalWidth === 0).map(i => i.getAttribute('src'))
    );
    if (brokenImgs.length) throw new Error(`Broken images in user-guide.html: ${brokenImgs.join(', ')}`);

    const ugPdfBuf = await page.pdf({
      path: userGuidePdfPath,
      format: 'A4',
      printBackground: true,
      preferCSSPageSize: true,
    });
    const ugInfo = extractPdfDestsAndLinks(ugPdfBuf);
    console.log(`\n[PDF 1] ${userGuidePdfPath}`);
    console.log(`  Pages: ${ugInfo.pageCount} (Target: 8-10 pages)`);

    // --- PDF 2: ElectronDB_Technical_Reference.pdf (2-pass TOC sync) ---
    await page.goto(pathToFileURL(techRefHtmlPath).href, { waitUntil: 'networkidle' });
    const pass1Buf = await page.pdf({
      format: 'A4',
      printBackground: true,
      preferCSSPageSize: true,
    });
    const pass1 = extractPdfDestsAndLinks(pass1Buf);
    console.log(`\n[PDF 2 Pass 1] Pages: ${pass1.pageCount}, Dests found: ${pass1.destPageMap.size}, Links found: ${pass1.linkTargets.length}`);

    // Inject real page numbers into data-target="sec-N"
    const missingDests = [];
    for (let i = 1; i <= 15; i++) {
      const id = `sec-${i}`;
      const pNum = pass1.destPageMap.get(id);
      if (!pNum) {
        missingDests.push(id);
      } else {
        const padded = String(pNum).padStart(2, '0');
        const re = new RegExp(`(<span\\s+class="toc-pg"\\s+data-target="${id}">)([^<]*)(<\\/span>)`, 'g');
        trHtml = trHtml.replace(re, `$1${padded}$3`);
      }
    }
    if (missingDests.length) {
      throw new Error(`Missing PDF destinations in Technical Reference: ${missingDests.join(', ')}`);
    }

    fs.writeFileSync(techRefHtmlPath, trHtml, 'utf8');

    // Pass 2 render
    await page.goto(pathToFileURL(techRefHtmlPath).href, { waitUntil: 'networkidle' });
    const pass2Buf = await page.pdf({
      path: techRefPdfPath,
      format: 'A4',
      printBackground: true,
      preferCSSPageSize: true,
    });
    const pass2 = extractPdfDestsAndLinks(pass2Buf);

    // Verify 0 drift between injected numbers and Pass 2 destinations + check every TOC link resolves
    const drifts = [];
    for (let i = 1; i <= 15; i++) {
      const id = `sec-${i}`;
      const p1 = pass1.destPageMap.get(id);
      const p2 = pass2.destPageMap.get(id);
      if (p1 !== p2) drifts.push(`${id}: pass1=${p1} vs pass2=${p2}`);
    }
    const unresolvedLinks = pass2.linkTargets.filter(t => !pass2.destPageMap.has(t));

    console.log(`[PDF 2 Pass 2] ${techRefPdfPath}`);
    console.log(`  Pages: ${pass2.pageCount} (Target: 15-20 pages)`);
    console.log(`  TOC section map: ${Array.from({ length: 15 }, (_, i) => `sec-${i+1}=p${pass2.destPageMap.get(`sec-${i+1}`)}`).join(', ')}`);
    console.log(`  Drifts: ${drifts.length} | Unresolved TOC links: ${unresolvedLinks.length}`);
    if (drifts.length) console.log('  DRIFTS:', drifts);
    if (unresolvedLinks.length) console.log('  UNRESOLVED:', unresolvedLinks);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
