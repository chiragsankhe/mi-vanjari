"""
Builds the MiVanjari client documentation set from the Markdown sources in ./src

    python build.py

Needs: python-docx, openpyxl, markdown (pip install python-docx openpyxl markdown)
       Microsoft Edge (used headless to draw the Mermaid diagrams and print PDFs; Mermaid is loaded
       from cdn.jsdelivr.net, so this step needs internet access).
Output: ./output
"""
import hashlib, os, re, shutil, subprocess, sys, tempfile
from pathlib import Path

import markdown
from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor

ROOT = Path(__file__).parent
SRC, OUT = ROOT / "src", ROOT / "output"
IMG = OUT / "diagrams"
EDGE = next((p for p in [r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
                         r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
                         r"C:\Program Files\Google\Chrome\Application\chrome.exe"] if os.path.exists(p)), None)
MERMAID = "https://cdn.jsdelivr.net/npm/mermaid@10.9.1/dist/mermaid.min.js"
NAVY, TEAL, ORANGE = "1F3A5F", "0E7C86", "E8743B"
FENCE = re.compile(r"```(\w*)\n(.*?)```", re.S)


def edge(*args, timeout=120):
    tmp = tempfile.mkdtemp()
    cmd = [EDGE, "--headless=new", "--disable-gpu", "--no-sandbox", f"--user-data-dir={tmp}", *args]
    try:
        return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def render_mermaid(code: str) -> Path | None:
    """Mermaid source -> PNG (cached by content hash). Returns None if rendering fails."""
    IMG.mkdir(parents=True, exist_ok=True)
    png = IMG / f"d_{hashlib.md5(code.encode()).hexdigest()[:10]}.png"
    if png.exists():
        return png
    work = Path(tempfile.mkdtemp())
    page = work / "a.html"
    page.write_text(f"""<html><body style="margin:0;background:#fff"><pre class="mermaid">{code.replace('<', '&lt;') if False else code}</pre>
<script src="{MERMAID}"></script><script>mermaid.initialize({{startOnLoad:true,theme:'base',themeVariables:{{primaryColor:'#DCEFF1',primaryBorderColor:'#0E7C86',lineColor:'#1F3A5F',fontFamily:'Segoe UI'}}}});</script></body></html>""", encoding="utf-8")
    dom = edge("--virtual-time-budget=15000", "--dump-dom", page.as_uri()).stdout
    m = re.search(r"(<svg.*?</svg>)", dom, re.S)
    if not m or "Syntax error" in m.group(1):
        print("  ! diagram failed to render", file=sys.stderr)
        return None
    svg = m.group(1)
    vb = re.search(r'viewBox="[\d.\-]+ [\d.\-]+ ([\d.]+) ([\d.]+)"', svg)
    w, h = (int(float(vb.group(1))) + 24, int(float(vb.group(2))) + 24) if vb else (1200, 800)
    svg = re.sub(r"max-width:[^;\"]+;?", "", svg, count=1)
    svg = re.sub(r"<svg ", f'<svg width="{w-24}" height="{h-24}" ', svg, count=1)
    shot = work / "b.html"
    shot.write_text(f'<html><body style="margin:12px;background:#fff">{svg}</body></html>', encoding="utf-8")
    edge("--force-device-scale-factor=2", f"--window-size={w},{h}", f"--screenshot={png}", shot.as_uri())
    shutil.rmtree(work, ignore_errors=True)
    return png if png.exists() else None


def with_diagrams(md: str) -> str:
    """Replace ```mermaid blocks with image markers  ![diagram](path)."""
    def sub(m):
        if m.group(1) != "mermaid":
            return m.group(0)
        png = render_mermaid(m.group(2))
        return f"\n![diagram]({png.as_posix()})\n" if png else m.group(0)
    return FENCE.sub(sub, md)


# ───────────────────────── PDF ─────────────────────────
CSS = f"""
@page {{ size: A4; margin: 16mm 14mm; }}
body {{ font-family: 'Segoe UI', Arial, sans-serif; font-size: 10.2pt; color:#1b2733; line-height:1.45; }}
h1 {{ color:#fff; background:linear-gradient(90deg,#{NAVY},#{TEAL}); padding:9px 14px; border-radius:6px; font-size:19pt; page-break-before:always; margin-top:0 }}
h1.first {{ page-break-before:avoid }}
h2 {{ color:#{NAVY}; border-bottom:3px solid #{ORANGE}; padding-bottom:3px; font-size:14.5pt; margin-top:22px }}
h3 {{ color:#{TEAL}; font-size:12pt; margin-bottom:4px; page-break-after:avoid }}
h4 {{ color:#{NAVY}; font-size:10.5pt }}
table {{ border-collapse:collapse; width:100%; margin:8px 0 12px; font-size:8.8pt; page-break-inside:auto }}
tr {{ page-break-inside:avoid }}
th {{ background:#{NAVY}; color:#fff; text-align:left; padding:5px 6px }}
td {{ border:1px solid #cfd8de; padding:4px 6px; vertical-align:top }}
tr:nth-child(even) td {{ background:#f3f8f9 }}
code {{ background:#eef3f5; padding:0 3px; border-radius:3px; font-family:Consolas,monospace; font-size:8.6pt }}
pre {{ background:#0f2433; color:#e6f1f3; padding:9px; border-radius:6px; font-size:8.2pt; white-space:pre-wrap; page-break-inside:avoid }}
pre code {{ background:none; color:inherit }}
blockquote {{ border-left:5px solid #{ORANGE}; background:#fff6ef; margin:10px 0; padding:6px 12px }}
img {{ max-width:100%; display:block; margin:8px auto; page-break-inside:avoid }}
.cover {{ height:250mm; display:flex; flex-direction:column; justify-content:center; text-align:center;
  background:linear-gradient(160deg,#{NAVY} 0%,#{TEAL} 70%,#{ORANGE} 140%); color:#fff; border-radius:12px; padding:30px }}
.cover h1 {{ background:none; font-size:30pt; page-break-before:avoid; padding:0 }}
.cover p {{ font-size:13pt; margin:6px 0 }}
li {{ margin:2px 0 }}
"""


def build_pdf(md_text: str, out: Path, title: str, subtitle: str):
    md_text = with_diagrams(md_text)
    body = markdown.markdown(md_text, extensions=["tables", "fenced_code", "sane_lists"])
    body = body.replace("<h1>", '<h1 class="first">', 1)
    body = re.sub(r'<img alt="diagram" src="([^"]+)"', lambda m: f'<img alt="diagram" src="file:///{m.group(1)}"', body)
    cover = f'<div class="cover"><p>MiVanjari · मी वंजारी</p><h1>{title}</h1><p>{subtitle}</p><p><b>https://mivanjari.com</b></p><p>Prepared 3 December 2026</p></div>'
    html = f"<html><head><meta charset='utf-8'><style>{CSS}</style></head><body>{cover}{body}</body></html>"
    page = out.with_suffix(".html")
    page.write_text(html, encoding="utf-8")
    edge(f"--print-to-pdf={out}", "--no-pdf-header-footer", "--virtual-time-budget=8000", page.as_uri(), timeout=240)
    page.unlink(missing_ok=True)
    print("  pdf ", out.name, "OK" if out.exists() else "FAILED")


# ───────────────────────── DOCX ─────────────────────────
INLINE = re.compile(r"(\*\*.+?\*\*|`.+?`|\*[^*\s][^*]*?\*)")


def shade(cell, hex_):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear"); shd.set(qn("w:color"), "auto"); shd.set(qn("w:fill"), hex_)
    tcPr.append(shd)


def add_runs(par, text, size=None, color=None):
    for part in INLINE.split(text):
        if not part:
            continue
        if part.startswith("**") and part.endswith("**"):
            r = par.add_run(part[2:-2]); r.bold = True
        elif part.startswith("`") and part.endswith("`"):
            r = par.add_run(part[1:-1]); r.font.name = "Consolas"; r.font.size = Pt((size or 10) - 1)
        elif part.startswith("*") and part.endswith("*") and len(part) > 2:
            r = par.add_run(part[1:-1]); r.italic = True
        else:
            r = par.add_run(part)
        if size and not (part.startswith("`")):
            r.font.size = Pt(size)
        if color:
            r.font.color.rgb = RGBColor.from_string(color)


def build_docx(md_text: str, out: Path, title: str, subtitle: str, page_breaks=True):
    md_text = with_diagrams(md_text)
    doc = Document()
    sec = doc.sections[0]
    sec.left_margin = sec.right_margin = Inches(0.8); sec.top_margin = sec.bottom_margin = Inches(0.8)
    doc.styles["Normal"].font.name = "Calibri"; doc.styles["Normal"].font.size = Pt(10.5)
    for lvl, col, sz in [(1, NAVY, 20), (2, TEAL, 15), (3, ORANGE, 12.5), (4, NAVY, 11)]:
        st = doc.styles[f"Heading {lvl}"]; st.font.name = "Calibri"; st.font.size = Pt(sz)
        st.font.color.rgb = RGBColor.from_string(col); st.font.bold = True

    # cover
    for _ in range(6): doc.add_paragraph()
    p = doc.add_paragraph(); add_runs(p, "MiVanjari · मी वंजारी", 14, TEAL)
    p = doc.add_paragraph(); r = p.add_run(title); r.bold = True; r.font.size = Pt(28); r.font.color.rgb = RGBColor.from_string(NAVY)
    p = doc.add_paragraph(); add_runs(p, subtitle, 14, ORANGE)
    p = doc.add_paragraph(); add_runs(p, "Website: https://mivanjari.com", 12)
    p = doc.add_paragraph(); add_runs(p, "Prepared 3 December 2026", 12)
    doc.add_page_break()

    lines = md_text.split("\n")
    i, first_h1 = 0, True
    while i < len(lines):
        ln = lines[i]
        if ln.startswith("```"):
            j = i + 1; code = []
            while j < len(lines) and not lines[j].startswith("```"):
                code.append(lines[j]); j += 1
            p = doc.add_paragraph()
            r = p.add_run("\n".join(code)); r.font.name = "Consolas"; r.font.size = Pt(8)
            p.paragraph_format.left_indent = Inches(0.2)
            i = j + 1; continue
        m = re.match(r"!\[diagram\]\((.+)\)", ln)
        if m:
            doc.add_picture(m.group(1), width=Inches(6.4)); i += 1; continue
        if ln.startswith("|") and i + 1 < len(lines) and re.match(r"^\|[\s:|-]+\|$", lines[i + 1].strip()):
            rows = []
            while i < len(lines) and lines[i].startswith("|"):
                if not re.match(r"^\|[\s:|-]+\|$", lines[i].strip()):
                    rows.append([c.strip() for c in lines[i].strip().strip("|").split("|")])
                i += 1
            n = max(len(r) for r in rows)
            t = doc.add_table(rows=len(rows), cols=n); t.style = "Table Grid"; t.alignment = WD_TABLE_ALIGNMENT.CENTER
            for ri, row in enumerate(rows):
                for ci in range(n):
                    cell = t.cell(ri, ci); cell.text = ""
                    par = cell.paragraphs[0]
                    add_runs(par, row[ci] if ci < len(row) else "", 8.5, "FFFFFF" if ri == 0 else None)
                    if ri == 0: shade(cell, NAVY)
                    elif ri % 2 == 0: shade(cell, "EEF6F7")
            doc.add_paragraph(); continue
        h = re.match(r"^(#{1,4}) (.*)", ln)
        if h:
            lvl = len(h.group(1))
            if lvl == 1 and page_breaks and not first_h1:
                doc.add_page_break()
            if lvl == 1: first_h1 = False
            doc.add_heading(re.sub(r"[*`]", "", h.group(2)), level=lvl)
        elif ln.strip() in ("---", ""):
            pass
        elif ln.startswith(">"):
            p = doc.add_paragraph(); p.paragraph_format.left_indent = Inches(0.3)
            add_runs(p, ln.lstrip("> ").strip(), 10, "7A3E12")
        elif re.match(r"^\s*[-*] ", ln):
            p = doc.add_paragraph(style="List Bullet"); add_runs(p, re.sub(r"^\s*[-*] ", "", ln))
        elif re.match(r"^\s*\d+\. ", ln):
            p = doc.add_paragraph(style="List Number"); add_runs(p, re.sub(r"^\s*\d+\. ", "", ln))
        else:
            p = doc.add_paragraph(); add_runs(p, ln)
        i += 1
    doc.save(out)
    print("  docx", out.name, "OK")


# ───────────────────────── XLSX ─────────────────────────
def build_xlsx(out: Path):
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill, Border, Side
    from openpyxl.worksheet.datavalidation import DataValidation
    wb = Workbook()
    head = PatternFill("solid", fgColor=NAVY); hf = Font(bold=True, color="FFFFFF")
    thin = Side(style="thin", color="B8C4CC"); border = Border(left=thin, right=thin, top=thin, bottom=thin)
    cols = ["ID", "Test case", "Steps", "Expected result", "Priority", "Status", "Tester", "Date", "Defect ID", "Notes"]
    M = {  # module -> list of (test, steps, expected, priority)
        "Auth": [
            ("Request login code", "Enter a valid email → Send code", "Email arrives within 1 min; generic success message", "High"),
            ("Wrong code", "Enter wrong 6-digit code 6 times", "Blocked after 5 attempts; asks for a new code", "High"),
            ("Expired code", "Wait > 10 min, enter code", "'OTP expired' message", "Medium"),
            ("Send-code rate limit", "Request 6 codes in one hour for one email", "6th request returns 429", "Medium"),
            ("Valid login + new user", "Enter correct code with a new email", "Account created; onboarding opens", "High"),
            ("Google sign-in", "Click Continue with Google (only if configured)", "Signed in; verified email only", "Medium"),
            ("Session refresh", "Keep tab open > 15 min then act", "Token silently refreshed; no logout", "High"),
            ("Logout / logout all", "Logout, then use back button; logout-all on another device", "Protected pages need login; other devices signed out", "High"),
            ("Banned user", "Admin bans a user; user tries login/API", "Login refused; API returns 401", "High")],
        "Profile": [
            ("Create profile 3 steps", "Complete onboarding with required fields", "Profile saved; shows in My Profile", "High"),
            ("Server validation", "Send invalid payload via Postman", "400 with field message", "High"),
            ("Photo upload", "Upload 5 photos incl. a large camera photo", "WebP stored; EXIF removed; blurred copy exists", "High"),
            ("Photo order / primary", "Drag photos; set primary", "Order persists after reload", "Medium"),
            ("Edit profile", "Change city and save", "Change visible immediately", "Medium"),
            ("Privacy toggles", "Switch PRIVATE, hide profile, show phone", "Other member view changes accordingly", "High"),
            ("Delete account", "Settings → delete", "User, photos removed; payment kept anonymised", "High"),
            ("Upload limits", "Upload an 18 MB image; select 12 photos; add photos beyond 10 on a profile", "Clear error messages: 15 MB per photo, 10 per upload, 10 per profile", "Medium")],
        "Matrimony": [
            ("Browse + filters", "Open Matches; apply age/city/education filters", "Correct results; infinite scroll works", "High"),
            ("Membership gate", "Open Matches without membership", "Paywall shown; API refuses", "High"),
            ("Locked private profile", "View a PRIVATE profile as non-connection", "Shows first name, age range, city, gotra, blurred photo only (S-01 fixed 3 Dec 2026)", "High"),
            ("Phone masking", "View public profile of someone with show-phone ON, not approved", "Phone masked", "High"),
            ("Follow request flow", "Send, accept, decline, cancel, block", "Statuses and notifications correct", "High"),
            ("Family contacts", "Approved vs unapproved viewer", "Numbers visible only to approved", "High"),
            ("Shortlist / viewers", "Toggle ♥; open 'who viewed me'", "Lists correct", "Medium"),
            ("Kundali match", "Open match with a profile having birth details", "Guna score and report", "Medium"),
            ("Block", "Block a member", "Profile invisible both ways; chat closed", "High")],
        "Match & Wedding Story": [
            ("Send match confirmation", "Open a bride profile as a groom; tap We Found Our Match; confirm", "Request sent; bride notified; both profiles still searchable", "High"),
            ("Same from the bride's side", "Bride sends to a groom", "Works the same", "High"),
            ("Duplicate / conflicting requests", "Send twice; send a second while one is pending; send to a member who already sent you one", "Each refused with a clear message", "High"),
            ("Only the receiver can answer", "Sender or another member tries to accept (API)", "404; nothing changes", "High"),
            ("Reject", "Receiver declines", "Both stay available; sender notified", "High"),
            ("Accept", "Receiver accepts and confirms", "Both MATCHED; both vanish from search and suggestions; accounts, chats, other modules work", "High"),
            ("Simultaneous accept", "Accept in two tabs at once", "Exactly one succeeds", "High"),
            ("New requests blocked", "Follow / family-contact / shortlist a matched profile (UI and API)", "Refused (403) with the matched message", "High"),
            ("Old profile link", "Open a matched member's old URL", "'Already Found Their Perfect Match' only; no details or buttons", "High"),
            ("History preserved", "Check earlier conversation and connections", "Messages and accepted connections intact", "High"),
            ("Pause / resume", "Pause, search, resume", "Hidden while paused; back on resume; blocked once matched", "Medium"),
            ("Engaged / married", "Couple records engagement and marriage", "Status updates; partner notified; invalid steps refused", "Medium"),
            ("Story auto-created", "After acceptance open My story", "Private story with both profile photos, no re-upload", "High"),
            ("Separate consent", "One member consents; then the other", "Not public until both; then goes to admin review", "High"),
            ("Edit re-asks partner", "One member edits the story text", "Partner's consent reset; story back to waiting", "Medium"),
            ("Withdraw consent", "Member withdraws after publication", "Story removed from carousel immediately", "High"),
            ("Admin approval", "Admin → Matrimony lifecycle → Wedding Stories → approve", "Story appears in the carousel on Matrimony page and Home", "High"),
            ("Admin reject / unpublish", "Reject with note; unpublish a live story", "Note required; couple notified; not public", "Medium"),
            ("Admin reversal", "Admin reverses a match with a reason", "Both profiles ACTIVE; story unpublished; audit row; both notified", "High"),
            ("Carousel with several couples", "Publish 3+ stories; test phone, tablet, desktop", "Same layout for all; scroll and paging work", "Medium"),
            ("Audit history", "Open History tab", "Every step shows actor, previous/new status, reason", "Medium")],
        "Chat": [
            ("Chat after connection", "Connected users exchange messages", "Instant delivery, read receipt, typing indicator", "High"),
            ("Chat without connection", "Message a non-connected profile", "Refused", "High"),
            ("Enquiry chat", "Message a business/service owner", "Allowed; context title shown", "Medium"),
            ("Socket reconnect", "Toggle network", "Reconnects; REST fallback works", "Medium"),
            ("Unauthorized room", "Join a conversation you are not part of", "app_error / refused", "High")],
        "Services": [
            ("Register vendor", "Fill ServiceForm with photos and a package", "Status PENDING; owner sees it", "High"),
            ("Admin approval", "Admin approves/rejects", "Listing public after approval; notification sent", "High"),
            ("Search / filter", "Open category; search", "Only APPROVED listings", "High"),
            ("Packages CRUD", "Add/edit/delete package", "Reflected publicly", "Medium"),
            ("Review", "Post a 1–5 review twice", "Second attempt updates/refuses (unique)", "Medium"),
            ("Suggest category", "Provider suggests new category", "Hidden until admin approves", "Low")],
        "Business": [
            ("Create listing", "Fill form with extra phones, map link", "Listing visible (auto-approved)", "High"),
            ("Edit/delete own", "Owner edits and deletes", "Works; others cannot", "High"),
            ("Search", "By category and location", "Correct results", "Medium"),
            ("Report listing", "Report a business", "Appears in admin reports", "Medium")],
        "Achievers": [
            ("Submit achievement", "Add academic entry with photo", "PENDING / unverified", "Medium"),
            ("Admin verify", "Verify entry", "Appears in public list; notification sent", "Medium"),
            ("Delete own", "Delete entry", "Removed", "Low")],
        "Astrology": [
            ("Rashi calculation", "Enter DOB/time/place (Palghar)", "Moon sign and nakshatra shown; compare with a trusted panchang", "High"),
            ("Place search", "Type an unknown village", "Suggestions or Palghar fallback notice", "Medium"),
            ("Guna Milan", "Match two sets of birth details", "36-point score with breakdown", "Medium"),
            ("Panchang / Muhurat", "Open today and month view", "Data displays; seeded dates flagged indicative", "Low")],
        "Payments": [
            ("Plan info", "Open membership card", "Fee ₹501, validity, start date from settings", "High"),
            ("Order creation", "Start payment (test keys)", "Server amount used; order stored", "High"),
            ("Successful payment", "Pay with Razorpay test card", "Membership active; receipt in Settings", "High"),
            ("Tampered amount", "Alter amount client-side", "Server ignores; verification fails if mismatched", "High"),
            ("Webhook only", "Close browser after paying", "Webhook activates membership once", "High"),
            ("Double processing", "Replay verify + webhook", "Single membership period only", "High"),
            ("Refund", "Admin refunds a payment", "Status REFUNDED; membership handling per policy", "Medium"),
            ("Production without keys", "Open checkout with no keys", "'Payments being set up' message", "Medium")],
        "Admin": [
            ("Admin login", "Email code + password", "Session 12 h; alert email received", "High"),
            ("Non-admin access", "Member opens /admin and /api/v1/admin", "403 and audit entry", "High"),
            ("Member login with admin role", "Admin role via normal login hits /admin API", "ADMIN_LOGIN_REQUIRED", "High"),
            ("Moderator limits", "Moderator tries settings/payments", "403", "High"),
            ("Member management", "Verify, ban, role change, grant membership", "Applied and audited", "High"),
            ("Audit log", "Open Security tab", "All actions listed without secrets", "Medium"),
            ("Settings change", "Change fee", "New orders use new fee", "Medium")],
        "Security": [
            ("Security headers", "Check CSP, HSTS, nosniff on live site", "Present", "High"),
            ("Authorization sweep", "Call every endpoint with no/other/banned token", "401/403/404 as designed", "High"),
            ("IDOR check", "Edit another user's listing/photo ID", "Refused", "High"),
            ("Injection probes", "Try SQL/script payloads in text fields", "Stored as text; rendered escaped", "High"),
            ("Rate limits", "Hammer send-otp / verify-otp", "429 after limits", "Medium"),
            ("Dependency audit", "npm audit --omit=dev", "Record advisories; target zero high", "High"),
            ("ZAP baseline", "Run OWASP ZAP baseline on staging", "No high alerts", "Medium")],
        "Deployment": [
            ("Health check", "GET /api/v1/health", "ok:true, db:true; ip is yours", "High"),
            ("HTTPS / redirects", "Open http:// and www", "Redirect to https; valid certificate", "High"),
            ("Deploy + rollback", "Push a trivial change; roll back in Render", "Both succeed", "Medium"),
            ("Backup + restore drill", "pg_dump then restore to new DB", "Row counts match; login works on restored copy", "High"),
            ("Email delivery", "Request code to Gmail/Outlook", "Inbox (not spam); SPF/DKIM aligned", "Medium")],
        "Compat & Perf": [
            ("Browsers", "Chrome, Edge, Firefox, Safari iOS, Samsung Internet", "Layout and login work", "High"),
            ("Phone widths", "360, 390, 414 px", "No horizontal scroll; cards fit", "High"),
            ("Slow network", "Throttle to Slow 4G; upload photos", "Usable; batches succeed", "Medium"),
            ("Lighthouse", "Run mobile Lighthouse on home and matches", "Record scores; no target claimed until measured", "Medium"),
            ("Load test", "k6 with 100 concurrent browse requests", "Record p95; DB CPU", "Medium")],
        "Legal": [
            ("Privacy page accuracy", "Compare text with behaviour", "Statements are true", "High"),
            ("Terms / Refund / Cookie pages", "Look in footer", "Exist and accessible (currently MISSING)", "High"),
            ("Consent stored", "Check DB for acceptance record", "Version + timestamp stored (currently NOT implemented)", "High"),
            ("Account deletion promise", "Delete account; inspect DB", "Matches policy text", "Medium")],
    }
    ws = wb.active; ws.title = "Summary"
    ws["A1"] = "MiVanjari – Project Validation Checklist"; ws["A1"].font = Font(bold=True, size=16, color=NAVY)
    ws["A2"] = "https://mivanjari.com · prepared 3 Dec 2026 · fill Status with Pass / Fail / Blocked / N/A"
    ws.append([]); ws.append(["Module", "Total", "Pass", "Fail", "Blocked", "Not run", "Pass %"])
    for c in ws[4]: c.fill = head; c.font = hf
    sheets = []
    for name, tests in M.items():
        s = wb.create_sheet(name[:30]); sheets.append(s.title)
        s.append(cols)
        for c in s[1]: c.fill = head; c.font = hf; c.alignment = Alignment(wrap_text=True)
        for n, (t, st, ex, pr) in enumerate(tests, 1):
            s.append([f"{name[:3].upper()}-{n:02d}", t, st, ex, pr, "Not run", "", "", "", ""])
        for row in s.iter_rows(min_row=2):
            for c in row: c.alignment = Alignment(wrap_text=True, vertical="top"); c.border = border
        for col, w in zip("ABCDEFGHIJ", [10, 30, 45, 45, 10, 11, 12, 12, 12, 30]): s.column_dimensions[col].width = w
        dv = DataValidation(type="list", formula1='"Not run,Pass,Fail,Blocked,N/A"', allow_blank=False)
        s.add_data_validation(dv); dv.add(f"F2:F{len(tests)+1}")
        dp = DataValidation(type="list", formula1='"High,Medium,Low"'); s.add_data_validation(dp); dp.add(f"E2:E{len(tests)+1}")
        s.freeze_panes = "A2"
    for r, sn in enumerate(sheets, 5):
        q = f"'{sn}'"
        ws.append([sn, f"=COUNTA({q}!A2:A200)", f'=COUNTIF({q}!F2:F200,"Pass")', f'=COUNTIF({q}!F2:F200,"Fail")',
                   f'=COUNTIF({q}!F2:F200,"Blocked")', f'=COUNTIF({q}!F2:F200,"Not run")', f"=IF(B{r}=0,0,C{r}/B{r})"])
        ws[f"G{r}"].number_format = "0%"
    last = 4 + len(sheets)
    ws.append(["TOTAL"] + [f"=SUM({c}5:{c}{last})" for c in "BCDEF"] + [f"=IF(B{last+1}=0,0,C{last+1}/B{last+1})"])
    ws[f"G{last+1}"].number_format = "0%"
    for c in ws[last + 1]: c.font = Font(bold=True)
    for col, w in zip("ABCDEFG", [22, 9, 9, 9, 9, 9, 9]): ws.column_dimensions[col].width = w

    d = wb.create_sheet("Defect Log")
    d.append(["Defect ID", "Module", "Title", "Steps to reproduce", "Expected", "Actual", "Severity", "Status", "Owner", "Reported", "Fix commit / PR", "Retest result", "Closed"])
    for c in d[1]: c.fill = head; c.font = hf
    d.append(["DEF-001", "Matrimony", "Locked private card showed name and real photo (audit S-01)", "View a private profile as non-connection", "Per Privacy page: first name, age range, blurred photo", "Full name, age, education, occupation, main photo returned", "High", "Fixed", "Chirag", "2026-12-03", "main d0a0921", "Re-test on live", ""])
    dv = DataValidation(type="list", formula1='"Critical,High,Medium,Low"'); d.add_data_validation(dv); dv.add("G2:G500")
    dv2 = DataValidation(type="list", formula1='"Open,In progress,Fixed,Retest,Closed,Won\'t fix"'); d.add_data_validation(dv2); dv2.add("H2:H500")
    for col, w in zip("ABCDEFGHIJKLM", [10, 14, 38, 38, 32, 32, 10, 12, 12, 12, 18, 14, 12]): d.column_dimensions[col].width = w

    g = wb.create_sheet("Acceptance & Warranty")
    rows = [("Stage", "Meaning", "Date", "Owner", "Signed off (Y/N)", "Notes"),
            ("Software testing complete", "Developer closes defects found in testing", "", "Developer", "", ""),
            ("UAT window", "Client tests with this checklist", "", "Client", "", "Suggest fixed number of days"),
            ("Client acceptance", "Written approval of accepted scope", "", "Client", "", ""),
            ("Go-live approval", "Legal pages + payment keys + backup drill done", "", "Client", "", ""),
            ("Warranty start", "= go-live date (to be agreed)", "", "Both", "", "No period has been agreed in the repository"),
            ("Warranty end", "Date written in the contract", "", "Both", "", ""),
            ("Maintenance plan", "Paid support after warranty", "", "Both", "", "Define SLA, updates, backups, monitoring"),
            ("Third-party accounts", "Render, Supabase, Cloudinary, Brevo, Razorpay, domain: who owns / pays", "", "Client", "", "")]
    for r in rows: g.append(list(r))
    for c in g[1]: c.fill = head; c.font = hf
    for col, w in zip("ABCDEF", [26, 55, 14, 12, 16, 45]): g.column_dimensions[col].width = w
    wb.save(out)
    print("  xlsx", out.name, "OK")


# ───────────────────────── main ─────────────────────────
def read(name): return (SRC / name).read_text(encoding="utf-8")


def main():
    if not EDGE:
        sys.exit("Microsoft Edge or Chrome not found")
    OUT.mkdir(exist_ok=True)
    main_md, diag_md = read("01_main.md"), read("MiVanjari_Architecture_Diagrams.md")
    # drop the duplicate H1 title of each source (the cover carries it)
    strip = lambda t: re.sub(r"^# .*?\n", "", t, count=1)
    complete = strip(main_md) + "\n\n# Appendix A – Architecture diagrams\n" + re.sub(r"^# .*?\n", "", diag_md, count=1).replace("\n## ", "\n### ")
    T = "Technical Architecture, Security, Deployment & Project Documentation"
    print("Rendering diagrams and building files …")
    build_pdf(complete, OUT / "MiVanjari_Complete_Technical_Documentation.pdf", "MiVanjari – " + T, "Complete technical documentation")
    build_docx(complete, OUT / "MiVanjari_Editable_Technical_Documentation.docx", "MiVanjari – " + T, "Editable version")
    build_pdf(strip(read("MiVanjari_Security_Audit_Report.md")), OUT / "MiVanjari_Security_Audit_Report.pdf", "MiVanjari – Security Audit Report", "Code-level review · 3 December 2026")
    build_pdf(strip(read("MiVanjari_API_Documentation.md")), OUT / "MiVanjari_API_Documentation.pdf", "MiVanjari – API Documentation", "Internal and external APIs")
    build_pdf(strip(read("MiVanjari_Client_QA_Preparation.md")), OUT / "MiVanjari_Client_QA_Preparation.pdf", "MiVanjari – Client Q&A Preparation", "80 questions with answers")
    build_docx(strip(read("MiVanjari_Client_Presentation_Script.md")), OUT / "MiVanjari_Client_Presentation_Script.docx", "MiVanjari – Client Presentation Script", "12–14 minute talk and glossary", page_breaks=False)
    build_xlsx(OUT / "MiVanjari_Project_Validation_Checklist.xlsx")
    shutil.copy(SRC / "MiVanjari_Architecture_Diagrams.md", OUT / "MiVanjari_Architecture_Diagrams.md")
    print("Done:", OUT)


if __name__ == "__main__":
    main()
