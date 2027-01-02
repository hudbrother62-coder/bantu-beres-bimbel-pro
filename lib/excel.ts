import { Data, definitions, Row } from "./domain";

const MONTHS_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

/** "2026-12-26" -> "26 Desember 2026"; nilai lain dikembalikan apa adanya. */
export function formatDateId(value: unknown): string {
  const s = String(value ?? "");
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return s;
  const month = MONTHS_ID[Number(m[2]) - 1];
  if (!month) return s;
  return `${Number(m[3])} ${month} ${m[1]}`;
}

/** "2026-12" -> "Desember 2026"; nilai lain dikembalikan apa adanya. */
export function formatMonthId(value: unknown): string {
  const s = String(value ?? "");
  const m = /^(\d{4})-(\d{2})$/.exec(s);
  if (!m) return s;
  const month = MONTHS_ID[Number(m[2]) - 1];
  return month ? `${month} ${m[1]}` : s;
}

/**
 * Baris ekspor yang bisa dibaca manusia untuk modul definisi generik:
 * kolom mengikuti urutan field definisi, header label Indonesia, tanpa id
 * internal, field referensi (studentId/classId/dll) diganti nama baris
 * tujuannya (termasuk arsip agar nama lama tetap tampil; tidak ditemukan
 * menjadi kosong, bukan UUID), tanggal diformat Indonesia, angka tetap angka.
 */
export function exportRowsFor(
  kind: string,
  tableRows: Row[],
  allRows: Row[],
): Data[] {
  const def = definitions[kind];
  if (!def) return tableRows.map((r) => ({ ...r.data }));
  const byId = new Map(allRows.map((r) => [r.id, r]));
  return tableRows.map((row) => {
    const out: Data = {};
    for (const field of def.fields) {
      const raw = row.data[field.key];
      if (field.ref) {
        const target = raw ? byId.get(String(raw)) : undefined;
        out[field.label] = target ? String(target.data.name ?? "") : "";
      } else if (field.type === "date") {
        out[field.label] = raw ? formatDateId(raw) : "";
      } else if (field.type === "number") {
        out[field.label] =
          raw === "" || raw === null || raw === undefined ? "" : Number(raw);
      } else {
        out[field.label] = raw ?? "";
      }
    }
    return out;
  });
}

/** Header ekspor generik walau belum ada baris data. */
export function exportHeadersFor(kind: string): string[] | undefined {
  const def = definitions[kind];
  return def ? def.fields.map((f) => f.label) : undefined;
}

/** Baris ekspor pembayaran: nama siswa, tanpa id/invoiceId/studentId/requestId. */
export function paymentRowsForExport(
  paymentRows: Row[],
  allRows: Row[],
): Data[] {
  const byId = new Map(allRows.map((r) => [r.id, r]));
  return paymentRows.map((row) => {
    const d = row.data;
    const student = d.studentId ? byId.get(String(d.studentId)) : undefined;
    return {
      Kuitansi: d.receipt ?? "",
      Siswa: student ? String(student.data.name ?? "") : "",
      "Tanggal diterima": d.date ? formatDateId(d.date) : "",
      "Bulan SPP": d.month ? formatMonthId(d.month) : "",
      "Nominal (Rp)":
        d.amount === "" || d.amount === null || d.amount === undefined
          ? ""
          : Number(d.amount),
      Metode: d.method ?? "",
      Catatan: d.notes ?? "",
      Status: d.voided ? "Dibatalkan" : "Tercatat",
    };
  });
}

export async function buildExcelBuffer(
  rows: Data[],
  headers?: string[],
  guide?: Data[],
) {
  const Excel = (await import("exceljs")).default;
  const book = new Excel.Workbook();
  book.creator = "Bantu Beres Bimbel Pro";
  const sheet = book.addWorksheet("Data");
  const keys = headers || Object.keys(rows[0] || {});
  sheet.addRow(keys);
  for (const row of rows) sheet.addRow(keys.map((k) => row[k] ?? ""));
  sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getRow(1).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF762484" },
  };
  sheet.columns.forEach((c) => {
    c.width = 24;
  });
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  if (guide) {
    const g = book.addWorksheet("Panduan");
    g.addRow(["Kolom", "Petunjuk"]);
    guide.forEach((r) => g.addRow([r.column, r.help]));
    g.getColumn(1).width = 25;
    g.getColumn(2).width = 90;
  }
  return book.xlsx.writeBuffer();
}

export async function downloadExcel(
  name: string,
  rows: Data[],
  headers?: string[],
  guide?: Data[],
) {
  const bytes = await buildExcelBuffer(rows, headers, guide);
  const url = URL.createObjectURL(
    new Blob([bytes as BlobPart], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name + ".xlsx";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
export async function readExcel(file: File) {
  if (file.size > 5 * 1024 * 1024)
    throw new Error("Ukuran file maksimal 5 MB.");
  if (!file.name.toLowerCase().endsWith(".xlsx"))
    throw new Error("Gunakan berkas .xlsx sesuai template.");
  const Excel = (await import("exceljs")).default;
  const b = new Excel.Workbook();
  await b.xlsx.load(await file.arrayBuffer());
  const s = b.getWorksheet("Data") || b.worksheets[0];
  if (!s || s.rowCount > 501) throw new Error("Maksimal 500 baris data.");
  const keys: string[] = [];
  s.getRow(1).eachCell((c, n) => (keys[n - 1] = String(c.text).trim()));
  const result: Data[] = [];
  s.eachRow((row, n) => {
    if (n === 1) return;
    const obj: Data = {};
    keys.forEach((k, i) => {
      const c = row.getCell(i + 1);
      if (c.type === 6)
        throw new Error(
          `Baris ${n}: formula tidak diterima. Gunakan nilai biasa.`,
        );
      const text = String(c.text ?? "").trim();
      const timeText = /^(\d{1,2})[:.](\d{2})(?::\d{2})?$/.exec(text);
      obj[k] =
        timeText && /jam|time/i.test(k)
          ? `${timeText[1].padStart(2, "0")}:${timeText[2]}`
          : c.value instanceof Date
            ? /jam|time/i.test(k) || /h/i.test(String(c.numFmt || ""))
              ? c.value.toISOString().slice(11, 16)
              : c.value.toISOString().slice(0, 10)
            : typeof c.value === "number"
              ? c.value
              : text;
    });
    if (Object.values(obj).some((v) => v !== "")) result.push(obj);
  });
  return result;
}
export function templateFor(kind: string, rows: Row[]) {
  const def = definitions[kind];
  const guide = def.fields.map((f) => ({
    column: f.label,
    help: `${f.required ? "Wajib diisi. " : ""}${f.options ? "Pilihan: " + f.options.join(", ") + ". " : ""}${f.ref ? "Tulis nama persis seperti di menu " + definitions[f.ref].title + "." : ""}`,
  }));
  return downloadExcel(
    "template-" + kind,
    [],
    def.fields.map((f) => f.label),
    guide,
  );
}
