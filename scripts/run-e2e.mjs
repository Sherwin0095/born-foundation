// BORN CARE — Full End-to-End API, Security, Persistence & Headless Browser Verification
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const PORT = 3011;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const TEST_DB_PATH = path.resolve(process.cwd(), ".private", `born-care-e2e-${Date.now()}.sqlite`);
const SHOT_DIR = path.resolve(process.cwd(), ".private", "screenshots");

function findBrowser() {
  const candidates = [
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  ];
  return candidates.find((p) => fs.existsSync(p));
}

async function waitForServer(timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${BASE_URL}/api/auth/session`);
      if (res.status === 200) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error("Timed out waiting for BORN CARE server to boot.");
}

async function apiWithCookies(cookieHeader, pathUrl, options = {}) {
  const headers = {
    ...(options.headers || {}),
    ...(cookieHeader ? { cookie: cookieHeader } : {}),
  };
  const res = await fetch(`${BASE_URL}${pathUrl}`, { ...options, headers });
  const setCookie = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  let nextCookie = cookieHeader;
  if (setCookie.length > 0) {
    const map = new Map();
    if (cookieHeader) {
      for (const pair of cookieHeader.split("; ")) {
        const [k, ...v] = pair.split("=");
        if (k) map.set(k, v.join("="));
      }
    }
    for (const sc of setCookie) {
      const firstPart = sc.split(";")[0];
      const [k, ...v] = firstPart.split("=");
      if (k) map.set(k, v.join("="));
    }
    nextCookie = Array.from(map.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join("; ");
  }
  return { res, cookie: nextCookie };
}

// Minimal ZIP/XLSX builder for testing Excel bulk import
function buildTestXlsx(headers, rows) {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  const crc32 = (buf) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = table[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const colLetter = (i) => String.fromCharCode(65 + i);
  const allRows = [headers, ...rows];
  const rowsXml = allRows
    .map(
      (r, ri) =>
        `<row r="${ri + 1}">${r
          .map((v, ci) => `<c r="${colLetter(ci)}${ri + 1}" t="inlineStr"><is><t>${String(v)}</t></is></c>`)
          .join("")}</row>`
    )
    .join("");
  const entries = [
    {
      name: "[Content_Types].xml",
      data: Buffer.from(
        `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`
      ),
    },
    {
      name: "_rels/.rels",
      data: Buffer.from(
        `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`
      ),
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      data: Buffer.from(
        `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`
      ),
    },
    {
      name: "xl/workbook.xml",
      data: Buffer.from(
        `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`
      ),
    },
    {
      name: "xl/worksheets/sheet1.xml",
      data: Buffer.from(
        `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rowsXml}</sheetData></worksheet>`
      ),
    },
  ];
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const e of entries) {
    const nameBuf = Buffer.from(e.name, "utf-8");
    const crc = crc32(e.data);
    const comp = zlib.deflateRawSync(e.data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(8, 8);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(comp.length, 18);
    lh.writeUInt32LE(e.data.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    locals.push(lh, nameBuf, comp);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(8, 10);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(comp.length, 20);
    ch.writeUInt32LE(e.data.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt32LE(offset, 42);
    centrals.push(ch, nameBuf);
    offset += lh.length + nameBuf.length + comp.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 1;
    this.pending = new Map();
  }
  async connect() {
    await new Promise((resolve, reject) => {
      this.ws.onopen = resolve;
      this.ws.onerror = reject;
    });
    this.ws.onmessage = (evt) => {
      const msg = JSON.parse(evt.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    };
  }
  send(method, params = {}) {
    const id = this.id++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() {
    this.ws.close();
  }
}

async function runBrowserCheck(adminPass, sessId) {
  const browserPath = findBrowser();
  if (!browserPath) {
    console.log("Skipping headless Chrome/Edge visual check (binary not found).");
    return;
  }

  const runSession = async (viewport, shotPrefix) => {
    const profileDir = path.resolve(process.cwd(), ".private", `cdp-${shotPrefix}-${Date.now()}`);
    fs.mkdirSync(profileDir, { recursive: true });
    const port = shotPrefix === "desktop" ? 9231 : 9232;
    const proc = spawn(
      browserPath,
      [
        `--remote-debugging-port=${port}`,
        "--headless=new",
        "--disable-gpu",
        "--no-first-run",
        "--no-default-browser-check",
        "--remote-allow-origins=*",
        `--user-data-dir=${profileDir}`,
        "about:blank",
      ],
      { stdio: "ignore" }
    );
    let client;
    try {
      let wsUrl = null;
      for (let i = 0; i < 30; i++) {
        try {
          const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
          const page = pages.find((p) => p.type === "page");
          if (page) {
            wsUrl = page.webSocketDebuggerUrl;
            break;
          }
        } catch {
          await new Promise((r) => setTimeout(r, 250));
        }
      }
      assert.ok(wsUrl, "DevTools websocket ready");
      client = new CDPClient(wsUrl);
      await client.connect();
      await client.send("Page.enable");
      await client.send("Runtime.enable");
      await client.send("Emulation.setDeviceMetricsOverride", {
        width: viewport.width,
        height: viewport.height,
        deviceScaleFactor: 1,
        mobile: viewport.width < 600,
      });

      const navigate = async (url) => {
        await client.send("Page.navigate", { url });
        await new Promise((r) => setTimeout(r, 1400));
      };

      const evalJs = async (expression) => {
        const res = await client.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
        return res.result?.value;
      };

      const saveShot = async (filename) => {
        const { data } = await client.send("Page.captureScreenshot", { format: "png" });
        fs.writeFileSync(path.join(SHOT_DIR, filename), Buffer.from(data, "base64"));
      };

      await navigate(`${BASE_URL}/login`);
      await saveShot(`${shotPrefix}-login.png`);
      await evalJs(`
        (async () => {
          const email = document.querySelector('input[type="email"]');
          const pass = document.querySelector('input[type="password"]');
          const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
          nativeSetter.call(email, 'care-admin@bornfoundation.org');
          email.dispatchEvent(new Event('input', { bubbles: true }));
          nativeSetter.call(pass, ${JSON.stringify(adminPass)});
          pass.dispatchEvent(new Event('input', { bubbles: true }));
          document.querySelector('button[type="submit"]').click();
        })()
      `);
      await new Promise((r) => setTimeout(r, 1800));

      const currentUrl = await evalJs("window.location.pathname");
      assert.equal(currentUrl, "/care", `${shotPrefix} browser login redirects to /care`);
      const dashOverflow = await evalJs("document.documentElement.scrollWidth > window.innerWidth + 1");
      assert.equal(dashOverflow, false, `${shotPrefix} dashboard has zero horizontal overflow`);
      await saveShot(`${shotPrefix}-dashboard.png`);

      await navigate(`${BASE_URL}/care/beneficiaries`);
      const benText = await evalJs("document.body.innerText");
      assert.ok(benText.includes("Kiran E2E Synthetic"), `${shotPrefix} persists beneficiary across browser context`);
      await saveShot(`${shotPrefix}-beneficiaries.png`);

      await navigate(`${BASE_URL}/care/attendance?sessionId=${encodeURIComponent(sessId)}`);
      const attOverflow = await evalJs("document.documentElement.scrollWidth > window.innerWidth + 1");
      assert.equal(attOverflow, false, `${shotPrefix} attendance view has zero horizontal overflow`);
      await saveShot(`${shotPrefix}-attendance.png`);

      await navigate(`${BASE_URL}/care/reports`);
      await saveShot(`${shotPrefix}-reports.png`);

      await navigate(`${BASE_URL}/care/audit`);
      await saveShot(`${shotPrefix}-audit.png`);
    } finally {
      if (client) client.close();
      if (process.platform === "win32" && proc.pid) {
        spawnSync("taskkill", ["/PID", String(proc.pid), "/T", "/F"], { stdio: "ignore" });
      } else {
        proc.kill("SIGTERM");
      }
      fs.rmSync(profileDir, { recursive: true, force: true });
    }
  };

  await runSession({ width: 1280, height: 800 }, "desktop");
  await runSession({ width: 390, height: 844 }, "mobile");
}

async function run() {
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  fs.mkdirSync(path.dirname(TEST_DB_PATH), { recursive: true });

  const env = {
    ...process.env,
    NEXT_PUBLIC_CARE_OFFLINE_MODE: "true",
    ALLOW_LOCAL_CARE_DB: "true",
    CARE_SQLITE_PATH: TEST_DB_PATH,
    NEXT_PUBLIC_CARE_SITE_URL: BASE_URL,
  };

  console.log("[1/4] Starting BORN CARE production server on port 3011...");
  const nextBin = path.resolve(process.cwd(), "node_modules", "next", "dist", "bin", "next");
  const server = spawn(process.execPath, [nextBin, "start", "-p", String(PORT)], {
    env,
    stdio: "inherit",
    shell: false,
  });

  try {
    await waitForServer();

    const credPath = path.resolve(process.cwd(), ".private", "care-local-credentials.json");
    assert.ok(fs.existsSync(credPath), "Local credentials file must exist after boot");
    const creds = JSON.parse(fs.readFileSync(credPath, "utf-8")).passwordByEmail;
    const adminPass = creds["care-admin@bornfoundation.org"];
    const staffPass = creds["care-staff@bornfoundation.org"];
    const auditorPass = creds["care-auditor@bornfoundation.org"];

    console.log("[2/4] Verifying unauthorised access rejection, RBAC, workflows, imports & exports...");
    for (const ep of ["/api/care/overview", "/api/care/participants", "/api/care/sessions", "/api/care/reports", "/api/care/audit"]) {
      const unauth = await fetch(`${BASE_URL}${ep}`);
      assert.equal(unauth.status, 401, `Anonymous ${ep} must return 401`);
    }

    const loginAdmin = await apiWithCookies("", "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "care-admin@bornfoundation.org", password: adminPass }),
    });
    assert.equal(loginAdmin.res.status, 200);
    const adminCookie = loginAdmin.cookie;

    const progRes = await apiWithCookies(adminCookie, "/api/care/programmes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "programme",
        code: "E2E-NUT",
        name: "E2E Nutrition Support",
        category: "nutrition",
        participant_category: "beneficiary",
        requires_check_in_out: true,
        default_start_time: "12:00",
        default_end_time: "13:30",
        grace_period_minutes: 10,
      }),
    });
    assert.equal(progRes.res.status, 201);
    const createdProg = (await progRes.res.json()).programme;

    const grpRes = await apiWithCookies(adminCookie, "/api/care/programmes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "group",
        programme_id: createdProg.id,
        code: "E2E-GRP-1",
        name: "E2E Morning Meal Group",
      }),
    });
    assert.equal(grpRes.res.status, 201);
    const createdGrp = (await grpRes.res.json()).group;

    // Safeguarding gate check
    const realBlocked = await apiWithCookies(adminCookie, "/api/care/participants", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        participant_type: "beneficiary",
        full_name: "Real Blocked Check",
        joining_date: "2026-11-01",
        primary_programme_id: createdProg.id,
        is_synthetic: false,
      }),
    });
    assert.equal(realBlocked.res.status, 403);

    const benRes = await apiWithCookies(adminCookie, "/api/care/participants", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        participant_type: "beneficiary",
        full_name: "Kiran E2E Synthetic",
        date_of_birth: "2015-05-10",
        joining_date: "2026-11-15",
        primary_programme_id: createdProg.id,
        primary_group_id: createdGrp.id,
        is_synthetic: true,
      }),
    });
    assert.equal(benRes.res.status, 201);
    const createdBen = (await benRes.res.json()).participant;

    // Duplicate detection
    const dupRes = await apiWithCookies(adminCookie, "/api/care/participants", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        participant_type: "beneficiary",
        full_name: "Kiran E2E Synthetic",
        date_of_birth: "2015-05-10",
        joining_date: "2026-11-15",
        primary_programme_id: createdProg.id,
        primary_group_id: createdGrp.id,
        is_synthetic: true,
      }),
    });
    assert.equal(dupRes.res.status, 409);

    // Enrolment date respect
    const earlySessRes = await apiWithCookies(adminCookie, "/api/care/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Before Joining Session",
        session_type: "daily_attendance",
        programme_id: createdProg.id,
        group_id: createdGrp.id,
        session_date: "2026-11-10",
      }),
    });
    assert.equal(earlySessRes.res.status, 201);
    const earlySess = (await earlySessRes.res.json()).session;
    const earlyDetail = await (await apiWithCookies(adminCookie, `/api/care/sessions/${earlySess.id}`)).res.json();
    assert.equal(earlyDetail.participants.length, 0);

    // Active session
    const sessRes = await apiWithCookies(adminCookie, "/api/care/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "E2E Nutrition Session",
        session_type: "morning_session",
        programme_id: createdProg.id,
        group_id: createdGrp.id,
        session_date: "2026-12-08",
        requires_time_tracking: true,
      }),
    });
    assert.equal(sessRes.res.status, 201);
    const sess = (await sessRes.res.json()).session;

    const markRes = await apiWithCookies(adminCookie, `/api/care/sessions/${sess.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        expectedVersion: sess.version,
        entries: [
          {
            participant_id: createdBen.id,
            status: "present",
            check_in_time: "12:05",
            check_out_time: "13:30",
            reason: "On time",
          },
        ],
      }),
    });
    assert.equal(markRes.res.status, 200);

    // Concurrent stale version conflict
    const staleRes = await apiWithCookies(adminCookie, `/api/care/sessions/${sess.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        expectedVersion: sess.version,
        entries: [{ participant_id: createdBen.id, status: "absent" }],
      }),
    });
    assert.equal(staleRes.res.status, 409);

    // Workflow submit -> finalise -> block direct edit -> controlled correction
    assert.equal((await apiWithCookies(adminCookie, `/api/care/sessions/${sess.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetStatus: "submitted" }),
    })).res.status, 200);

    assert.equal((await apiWithCookies(adminCookie, `/api/care/sessions/${sess.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetStatus: "finalised" }),
    })).res.status, 200);

    assert.equal((await apiWithCookies(adminCookie, `/api/care/sessions/${sess.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ entries: [{ participant_id: createdBen.id, status: "absent" }] }),
    })).res.status, 409);

    assert.equal((await apiWithCookies(adminCookie, "/api/care/corrections", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        session_id: sess.id,
        participant_id: createdBen.id,
        new_status: "late",
        new_check_in: "12:25",
        reason: "Verified late bus arrival by coordinator",
      }),
    })).res.status, 201);

    // Holiday handling
    assert.equal((await apiWithCookies(adminCookie, "/api/care/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "holiday",
        holiday_date: "2026-12-25",
        title: "Winter Holiday",
        holiday_type: "organisation_holiday",
      }),
    })).res.status, 201);
    const holOverview = await (await apiWithCookies(adminCookie, "/api/care/overview?date=2026-12-25")).res.json();
    assert.equal(holOverview.dashboard.expectedToday, 0);

    // Excel template & import validation
    const tplRes = await apiWithCookies(adminCookie, "/api/care/participants/import");
    assert.equal(tplRes.res.status, 200);
    assert.ok((await tplRes.res.arrayBuffer()).byteLength > 500);

    const xlsxBuf = buildTestXlsx(
      ["full_name", "participant_type", "date_of_birth", "gender", "joining_date", "programme_code", "group_code"],
      [
        ["Meenakshi Excel (Synthetic)", "beneficiary", "2014-03-11", "Female", "2026-11-20", "E2E-NUT", "E2E-GRP-1"],
        ["Bad Future Row", "beneficiary", "2099-01-01", "Female", "2026-11-20", "E2E-NUT", "E2E-GRP-1"],
      ]
    );
    const form = new FormData();
    form.append("file", new Blob([xlsxBuf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), "import.xlsx");
    form.append("is_synthetic", "true");
    const impRes = await apiWithCookies(adminCookie, "/api/care/participants/import", { method: "POST", body: form });
    assert.equal(impRes.res.status, 200);
    const impJson = await impRes.res.json();
    assert.equal(impJson.importedCount, 1);
    assert.equal(impJson.errors.length, 1);

    // PDF, XLSX & CSV exports
    const pdfRes = await apiWithCookies(adminCookie, "/api/care/reports?type=monthly_register&fromDate=2026-12-01&toDate=2026-12-31&format=pdf");
    assert.equal(pdfRes.res.status, 200);
    const pdfText = Buffer.from(await pdfRes.res.arrayBuffer()).toString("utf-8");
    assert.ok(pdfText.startsWith("%PDF-1.4"));

    const xlsxRepRes = await apiWithCookies(adminCookie, "/api/care/reports?type=monthly_register&fromDate=2026-12-01&toDate=2026-12-31&format=xlsx");
    assert.equal(xlsxRepRes.res.status, 200);
    assert.ok((await xlsxRepRes.res.arrayBuffer()).byteLength > 800);

    const csvRepRes = await apiWithCookies(adminCookie, "/api/care/reports?type=monthly_register&fromDate=2026-12-01&toDate=2026-12-31&format=csv");
    assert.equal(csvRepRes.res.status, 200);

    // Scoped RBAC & Auditor Read-Only
    const loginStaff = await apiWithCookies("", "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "care-staff@bornfoundation.org", password: staffPass }),
    });
    assert.equal(loginStaff.res.status, 200);
    assert.equal((await apiWithCookies(loginStaff.cookie, `/api/care/sessions/${sess.id}`)).res.status, 404);

    const loginAuditor = await apiWithCookies("", "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "care-auditor@bornfoundation.org", password: auditorPass }),
    });
    assert.equal(loginAuditor.res.status, 200);
    assert.equal(
      (
        await apiWithCookies(loginAuditor.cookie, "/api/care/participants", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ full_name: "Blocked", participant_type: "beneficiary", joining_date: "2026-12-01", primary_programme_id: createdProg.id }),
        })
      ).res.status,
      403
    );

    // Audit immutability
    assert.equal((await apiWithCookies(adminCookie, "/api/care/audit", { method: "DELETE" })).res.status, 405);
    const auditData = await (await apiWithCookies(adminCookie, "/api/care/audit")).res.json();
    assert.ok(auditData.events.some((e) => e.action === "ATTENDANCE_CORRECTED"));
    assert.ok(auditData.events.some((e) => e.action === "REPORT_EXPORTED"));

    // Verify all authenticated SSR pages render HTTP 200 without errors & anonymous access redirects
    const anonCare = await fetch(`${BASE_URL}/care`, { redirect: "manual" });
    assert.equal(anonCare.status, 307, "Unauthenticated /care must redirect to /login");

    const uiRoutes = [
      { path: "/care", marker: "Attendance Overview" },
      { path: `/care/attendance?sessionId=${encodeURIComponent(sess.id)}`, marker: "Daily Attendance" },
      { path: "/care/beneficiaries", marker: "Kiran E2E Synthetic" },
      { path: "/care/calendar", marker: "Attendance Calendar" },
      { path: "/care/staff-attendance", marker: "Separated Staff" },
      { path: "/care/reports", marker: "Reports &amp; Analytics" },
      { path: "/care/settings", marker: "System Settings" },
      { path: "/care/audit", marker: "Protected Audit History" },
    ];
    for (const r of uiRoutes) {
      const pageRes = await apiWithCookies(adminCookie, r.path);
      assert.equal(pageRes.res.status, 200, `Authenticated ${r.path} must return HTTP 200`);
      const html = await pageRes.res.text();
      assert.ok(html.includes(r.marker), `${r.path} renders expected marker "${r.marker}"`);
      assert.ok(!html.includes("__next_error__"), `${r.path} must not trigger Next.js error boundary`);
    }

    if (process.argv.includes("--api-only")) {
      console.log("[3/4] Skipping headless browser UI check (--api-only).");
    } else {
      console.log("[3/4] Running multi-browser Chrome/Edge E2E persistence & responsive checks...");
      await runBrowserCheck(adminPass, sess.id);
    }

    console.log("[4/4] ALL E2E CHECKS PASSED!");
  } finally {
    if (process.platform === "win32" && server.pid) {
      spawnSync("taskkill", ["/PID", String(server.pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      server.kill("SIGTERM");
    }
    if (fs.existsSync(TEST_DB_PATH)) {
      try {
        fs.unlinkSync(TEST_DB_PATH);
      } catch {
        // ignore
      }
    }
  }
  process.exit(0);
}

run().catch((err) => {
  console.error("E2E FAILURE:", err);
  process.exit(1);
});
