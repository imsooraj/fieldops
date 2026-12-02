import PDFDocument from "pdfkit";

/*
 * Drawing only: everything here is already permitted for the reader. The data
 * is gathered (and access checked) in services/report-pdf.service.ts.
 */
export type Tone = "good" | "warn" | "bad" | "plain";

export type ReportData = {
  organizationName: string;
  reference: string;
  title: string;
  version: number;
  status: { label: string; tone: Tone };
  generatedAt: string;
  details: [label: string, value: string][];
  narrative: [heading: string, text: string][];
  inspections: {
    name: string;
    rows: { question: string; result: string; tone: Tone; notes: string }[];
    escalation: string | null;
  }[];
  parts: { name: string; sku: string; type: string; quantity: string }[];
  signatures: { name: string; role: string; signedAt: string; image: Buffer }[];
  reviews: { decision: string; tone: Tone; reviewer: string; date: string; comments: string | null }[];
};

const COLOR = {
  navy: "#14243a",
  accent: "#2563eb",
  text: "#172033",
  muted: "#67728a",
  line: "#dfe4ec",
  shade: "#f5f7fa",
  white: "#ffffff",
};

const TONES: Record<Tone, { text: string; fill: string }> = {
  good: { text: "#1c6b3a", fill: "#e7f6ec" },
  warn: { text: "#8a5a0c", fill: "#fff4df" },
  bad: { text: "#b42318", fill: "#fdecea" },
  plain: { text: "#172033", fill: "#eef2f8" },
};

const REGULAR = "Helvetica";
const BOLD = "Helvetica-Bold";
const MARGIN = 48;
const FOOTER_SPACE = 34;
const CELL = 7;

type Cell = { text: string; bold?: boolean; color?: string; align?: "left" | "right" };
type Column = { header: string; width: number; align?: "left" | "right" };

export function renderServiceReport(data: ReportData) {
  const doc = new PDFDocument({
    size: "A4",
    margins: { top: MARGIN, left: MARGIN, right: MARGIN, bottom: MARGIN + FOOTER_SPACE },
    // Pages are kept until the end so each footer can say "page X of Y".
    bufferPages: true,
    info: { Title: `Service report - ${data.title}`, Author: data.organizationName },
  });
  const width = doc.page.width - MARGIN * 2;
  const bottom = () => doc.page.height - doc.page.margins.bottom;

  const ensureRoom = (height: number) => {
    if (doc.y + height > bottom()) doc.addPage();
  };

  const textHeight = (text: string, w: number, font = REGULAR, size = 9) =>
    doc.font(font).fontSize(size).heightOfString(text, { width: w, lineGap: 1.5 });

  const write = (
    text: string,
    x: number,
    y: number,
    options: { width: number; font?: string; size?: number; color?: string; align?: "left" | "right" | "center" }
  ) => {
    doc
      .font(options.font ?? REGULAR)
      .fontSize(options.size ?? 9)
      .fillColor(options.color ?? COLOR.text)
      .text(text, x, y, { width: options.width, align: options.align ?? "left", lineGap: 1.5 });
  };

  const rule = (y: number, color = COLOR.line, thickness = 0.7) =>
    doc.moveTo(MARGIN, y).lineTo(MARGIN + width, y).lineWidth(thickness).strokeColor(color).stroke();

  // Space between the end of one section and the next heading.
  const SECTION_GAP = 20;

  // A heading never ends a page on its own: `keep` is the room its content needs.
  const section = (title: string, keep = 60) => {
    // The gap, then 22 for the heading and its rule.
    ensureRoom(SECTION_GAP + 22 + keep);
    // No gap is needed at the top of a new page.
    const y = doc.y <= doc.page.margins.top ? doc.y : doc.y + SECTION_GAP;
    write(title.toUpperCase(), MARGIN, y + 1, { width, font: BOLD, size: 10, color: COLOR.navy });
    rule(y + 16);
    doc.x = MARGIN;
    doc.y = y + 22;
  };

  const rowHeight = (cells: Cell[], columns: Column[]) =>
    Math.max(
      ...cells.map((cell, i) => textHeight(cell.text, columns[i]!.width - CELL * 2, cell.bold ? BOLD : REGULAR))
    ) + CELL * 2 - 4;

  const table = (columns: Column[], rows: Cell[][]) => {
    const header = () => {
      const y = doc.y;
      doc.rect(MARGIN, y, width, 18).fill(COLOR.navy);
      let x = MARGIN;
      for (const column of columns) {
        write(column.header.toUpperCase(), x + CELL, y + 5.5, {
          width: column.width - CELL * 2,
          font: BOLD,
          size: 7.5,
          color: COLOR.white,
          align: column.align,
        });
        x += column.width;
      }
      doc.y = y + 18;
    };

    ensureRoom(20 + (rows[0] ? rowHeight(rows[0], columns) : 0));
    header();

    rows.forEach((cells, index) => {
      const height = rowHeight(cells, columns);

      // The column titles repeat on every page the table reaches.
      if (doc.y + height > bottom()) {
        doc.addPage();
        header();
      }

      const y = doc.y;
      if (index % 2 === 1) doc.rect(MARGIN, y, width, height).fill(COLOR.shade);
      let x = MARGIN;
      cells.forEach((cell, i) => {
        write(cell.text, x + CELL, y + CELL - 1.5, {
          width: columns[i]!.width - CELL * 2,
          font: cell.bold ? BOLD : REGULAR,
          color: cell.color,
          align: columns[i]!.align,
        });
        x += columns[i]!.width;
      });
      rule(y + height);
      doc.y = y + height;
    });

    doc.x = MARGIN;
  };

  const badge = (label: string, tone: Tone, right: number, y: number) => {
    const text = label.toUpperCase();
    const w = doc.font(BOLD).fontSize(8).widthOfString(text) + 18;
    doc.roundedRect(right - w, y, w, 18, 9).fill(TONES[tone].fill);
    write(text, right - w, y + 5.5, { width: w, font: BOLD, size: 8, color: TONES[tone].text, align: "center" });
  };

  // ---- Header ----
  write(data.organizationName, MARGIN, 30, { width: width * 0.65, font: BOLD, size: 10, color: COLOR.accent });
  write("Service Report", MARGIN, 46, { width: width * 0.65, font: BOLD, size: 22, color: COLOR.navy });
  badge(data.status.label, data.status.tone, MARGIN + width, 32);
  write(`Ref. ${data.reference.slice(0, 8).toUpperCase()}  |  Version ${data.version}`, MARGIN + width - 220, 58, {
    width: 220,
    color: COLOR.muted,
    align: "right",
  });
  rule(84, COLOR.navy, 1.2);
  const titleHeight = textHeight(data.title, width, BOLD, 13);
  write(data.title, MARGIN, 96, { width, font: BOLD, size: 13 });
  doc.y = 96 + titleHeight;

  // ---- Job details: two label/value pairs per row ----
  section("Job details");
  const label = 82;
  const value = width / 2 - label;
  for (let i = 0; i < data.details.length; i += 2) {
    const pair = data.details.slice(i, i + 2);
    const room = (pair.length === 1 ? width - label : value) - CELL * 2;
    const height = Math.max(...pair.map(([, text]) => textHeight(text, room))) + CELL * 2 - 4;
    ensureRoom(height);
    const y = doc.y;
    pair.forEach(([name, text], column) => {
      const x = MARGIN + (width / 2) * column;
      // A value left on its own takes the whole row.
      const half = pair.length === 1 ? width : width / 2;
      doc.rect(x, y, label, height).fill(COLOR.shade);
      write(name, x + CELL, y + CELL, { width: label - CELL * 2, font: BOLD, size: 8, color: COLOR.muted });
      write(text, x + label + CELL, y + CELL, { width: half - label - CELL * 2 });
      doc.rect(x, y, half, height).lineWidth(0.7).strokeColor(COLOR.line).stroke();
    });
    doc.y = y + height;
  }
  doc.x = MARGIN;

  // ---- Written findings ----
  for (const [heading, text] of data.narrative) {
    section(heading, 28);
    // Flows onto further pages by itself when long.
    doc.font(REGULAR).fontSize(10).fillColor(COLOR.text).text(text, MARGIN, doc.y, { width, lineGap: 3 });
  }

  // ---- Inspections ----
  for (const inspection of data.inspections) {
    section(`Inspection: ${inspection.name}`);
    const columns: Column[] = [
      { header: "#", width: 28 },
      { header: "Check", width: width - 28 - 92 - 150 },
      { header: "Result", width: 92 },
      { header: "Notes", width: 150 },
    ];
    table(
      columns,
      inspection.rows.map((row, i) => [
        { text: String(i + 1), color: COLOR.muted },
        { text: row.question },
        { text: row.result, bold: row.tone !== "plain", color: TONES[row.tone].text },
        { text: row.notes, color: COLOR.muted },
      ])
    );

    if (inspection.escalation) {
      const text = `Safety escalation: ${inspection.escalation}`;
      const height = textHeight(text, width - 24, BOLD) + 14;
      ensureRoom(height + 8);
      const y = doc.y + 8;
      doc.rect(MARGIN, y, width, height).fill(TONES.bad.fill);
      write(text, MARGIN + 12, y + 7, { width: width - 24, font: BOLD, color: TONES.bad.text });
      doc.y = y + height;
    }
  }

  // ---- Parts ----
  if (data.parts.length > 0) {
    section("Parts used");
    table(
      [
        { header: "Part", width: width - 110 - 80 - 90 },
        { header: "SKU", width: 110 },
        { header: "Type", width: 80 },
        { header: "Quantity", width: 90, align: "right" },
      ],
      data.parts.map((part) => [
        { text: part.name },
        { text: part.sku, color: COLOR.muted },
        { text: part.type },
        { text: part.quantity, bold: true },
      ])
    );
  }

  // ---- Signatures: side by side ----
  if (data.signatures.length > 0) {
    const box = { width: (width - 12) / 2, height: 100 };
    section("Sign-off", box.height);
    let y = doc.y;

    data.signatures.forEach((signature, i) => {
      const column = i % 2;
      if (column === 0) {
        if (i > 0) y += box.height + 10;
        if (y + box.height > bottom()) {
          doc.addPage();
          y = doc.y;
        }
      }
      const x = MARGIN + column * (box.width + 12);
      doc.roundedRect(x, y, box.width, box.height, 6).lineWidth(0.7).strokeColor(COLOR.line).stroke();
      doc.image(signature.image, x + 10, y + 10, { fit: [box.width - 20, 46], align: "center", valign: "center" });
      doc.moveTo(x + 10, y + 59).lineTo(x + box.width - 10, y + 59).strokeColor(COLOR.line).stroke();
      write(signature.name, x + 10, y + 64, { width: box.width - 20, font: BOLD });
      write(signature.role, x + 10, y + 76, { width: box.width - 20, size: 8, color: COLOR.muted });
      write(signature.signedAt, x + 10, y + 87, { width: box.width - 20, size: 8, color: COLOR.muted });
    });

    doc.x = MARGIN;
    doc.y = y + box.height;
  }

  // ---- Review ----
  if (data.reviews.length > 0) {
    section("Review");
    table(
      [
        { header: "Decision", width: 90 },
        { header: "Reviewer", width: 120 },
        { header: "Date", width: 120 },
        { header: "Comments", width: width - 330 },
      ],
      data.reviews.map((review) => [
        { text: review.decision, bold: true, color: TONES[review.tone].text },
        { text: review.reviewer },
        { text: review.date },
        { text: review.comments ?? "-", color: COLOR.muted },
      ])
    );
  }

  // ---- Footers ----
  const pages = doc.bufferedPageRange();
  for (let i = 0; i < pages.count; i += 1) {
    doc.switchToPage(pages.start + i);
    // Writing below the margin would otherwise start a new page.
    doc.page.margins.bottom = 0;
    const y = doc.page.height - MARGIN;
    rule(y - 8);
    write(`${data.organizationName}  |  Generated ${data.generatedAt}`, MARGIN, y, {
      width: width - 80,
      size: 7.5,
      color: COLOR.muted,
    });
    write(`Page ${i + 1} of ${pages.count}`, MARGIN + width - 80, y, {
      width: 80,
      size: 7.5,
      color: COLOR.muted,
      align: "right",
    });
  }

  doc.end();

  return doc;
}
