/**
 * `/c/<token>` — «رابط التأكيد», ONE ORDER'S ONE-TAP PAGE, AND NOTHING OF THE DASHBOARD'S LOOK (2/12).
 *
 * Reached with no session from a WhatsApp message, often on an old phone on a slow line. So: light, one column, big
 * buttons, and its rules inline in this layout (all under `.cl`) — an imported `.css` is a chunk of its own counted by the
 * first-load stylesheet budget, the reason `/v/layout.tsx` gives too. The page works without a line of script: every
 * button is a plain form.
 */
const STYLE = `
.cl{min-height:100vh;background:#f6f7fb;color:#1d2433;font-family:'Cairo',system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif;padding:16px;box-sizing:border-box}
.cl *{box-sizing:border-box}
.cl-card{max-width:440px;margin:0 auto;background:#fff;border:1px solid #e3e7ef;border-radius:16px;padding:20px;box-shadow:0 2px 10px rgba(20,30,60,.06)}
.cl-store{font-size:14px;color:#5b6478;margin:0 0 4px}
.cl-h{font-size:20px;font-weight:800;margin:0 0 12px;line-height:1.5}
.cl-goods{list-style:none;margin:0 0 12px;padding:0;font-size:16px;line-height:1.8}
.cl-row{display:flex;justify-content:space-between;gap:8px;border-top:1px dashed #e3e7ef;padding:8px 0;font-size:15px}
.cl-row b{font-weight:800}
.cl-btns{display:flex;flex-direction:column;gap:10px;margin-top:16px}
.cl-btn{display:block;width:100%;min-height:52px;border-radius:12px;border:1px solid #d5dbe6;background:#fff;color:#1d2433;font:inherit;font-size:17px;font-weight:700;cursor:pointer;padding:12px}
.cl-yes{background:#16a34a;border-color:#16a34a;color:#fff}
.cl-quiet{background:#fff;color:#6b7280;font-weight:600}
.cl-edit summary{list-style:none}
.cl-edit summary::-webkit-details-marker{display:none}
.cl-edit textarea{width:100%;min-height:90px;margin-top:10px;border:1px solid #d5dbe6;border-radius:12px;padding:10px;font:inherit;font-size:16px}
.cl-edit .cl-btn{margin-top:8px}
.cl-done{font-size:17px;line-height:1.8;margin:8px 0 0}
.cl-ok{color:#15803d;font-weight:800}
.cl-warn{background:#fff7e6;border:1px solid #f5d08a;border-radius:12px;padding:10px;font-size:14px;margin:0 0 12px}
.cl-foot{text-align:center;color:#8a93a6;font-size:12px;margin-top:14px}
`;

export default function ConfirmLinkLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <style>{STYLE}</style>
      {children}
    </>
  );
}
