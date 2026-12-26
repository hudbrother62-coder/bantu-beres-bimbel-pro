import { test } from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import {
  buildExcelBuffer,
  exportHeadersFor,
  exportRowsFor,
  paymentRowsForExport,
} from "../lib/excel";
import type { Row } from "../lib/domain";

const UUID =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const studentId = "f85522ee-0d62-4f6c-9327-cdf21a050585";
const classId = "3ccb8f4e-df7f-44d0-84ae-8044a3a922ce";
const programId = "345d4e3b-4bfc-463e-9ada-66addc7619ff";
const teacherId = "fb165ec1-9b70-40fa-8fea-248b6dae564f";

const row = (
  id: string,
  kind: string,
  data: Record<string, unknown>,
  archived = false,
): Row => ({ id, kind, data, archived, version: 1 });

const allRows: Row[] = [
  row(studentId, "students", { name: "Kevin" }),
  row(classId, "classes", { name: "Kelas 10" }),
  row(programId, "programs", { name: "Matematika SMA" }),
  row(teacherId, "teachers", { name: "Bu Asti" }),
  row("arsip-1", "classes", { name: "Kelas Lama" }, true),
];

async function readBack(rows: Record<string, unknown>[], headers?: string[]) {
  const bytes = await buildExcelBuffer(rows as never, headers);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(bytes as never);
  const sheet = book.getWorksheet("Data")!;
  const grid: unknown[][] = [];
  sheet.eachRow((r) => {
    const cells: unknown[] = [];
    r.eachCell({ includeEmpty: true }, (c) => cells.push(c.value));
    grid.push(cells);
  });
  return grid;
}

test("ekspor progress: header Indonesia, nama siswa/kelas, nol UUID", async () => {
  const progress = [
    row("9aff1bc-d0d4-46ed-a48b-f33e1d933119", "progress", {
      studentId,
      classId,
      date: "2026-12-26",
      name: "Eksponen",
      score: 80,
      notes: "Bagus",
    }),
  ];
  const exported = exportRowsFor("progress", progress, allRows);
  assert.deepEqual(exported, [
    {
      Siswa: "Kevin",
      Kelas: "Kelas 10",
      Tanggal: "26 Desember 2026",
      "Materi / evaluasi": "Eksponen",
      "Nilai (0–100)": 80,
      "Capaian & tindak lanjut": "Bagus",
    },
  ]);
  const grid = await readBack(exported, exportHeadersFor("progress"));
  assert.deepEqual(grid[0], [
    "Siswa",
    "Kelas",
    "Tanggal",
    "Materi / evaluasi",
    "Nilai (0–100)",
    "Capaian & tindak lanjut",
  ]);
  assert.equal(grid[1][0], "Kevin");
  assert.equal(grid[1][1], "Kelas 10");
  assert.equal(grid[1][4], 80);
  assert.ok(!UUID.test(JSON.stringify(grid)), "tidak boleh ada UUID");
});

test("ekspor kelas & pendaftaran: semua ref jadi nama, arsip tetap tampil", () => {
  const classes = exportRowsFor(
    "classes",
    [
      row("c1", "classes", {
        name: "Kelas 10",
        programId,
        teacherId,
        mode: "Kelompok",
        capacity: 12,
        location: "Ruang A",
        days: "Senin",
        time: "16:00",
        endTime: "17:30",
      }),
    ],
    allRows,
  );
  assert.equal(classes[0]["Program"], "Matematika SMA");
  assert.equal(classes[0]["Pengajar"], "Bu Asti");
  assert.equal(classes[0]["Kapasitas siswa"], 12);

  const enrollments = exportRowsFor(
    "enrollments",
    [
      row("e1", "enrollments", {
        studentId,
        classId: "arsip-1",
        startDate: "2026-10-01",
        endDate: "",
        discount: 0,
        status: "Aktif",
      }),
      row("e2", "enrollments", {
        studentId: "tidak-ditemukan",
        classId,
        startDate: "2026-10-02",
        discount: "",
        status: "Aktif",
      }),
    ],
    allRows,
  );
  assert.equal(enrollments[0]["Siswa"], "Kevin");
  assert.equal(enrollments[0]["Kelas"], "Kelas Lama");
  assert.equal(enrollments[0]["Tanggal mulai"], "1 Oktober 2026");
  assert.equal(enrollments[1]["Siswa"], "");
  assert.ok(!UUID.test(JSON.stringify(enrollments)));
});

test("ekspor agenda & pembayaran: nama tampil, tanpa id mentah", async () => {
  const agendas = exportRowsFor(
    "agendas",
    [
      row("a1", "agendas", {
        name: "Tryout",
        date: "2026-12-27",
        time: "09:00",
        endTime: "11:00",
        classId,
        location: "Aula",
        notes: "Bawa alat tulis",
      }),
    ],
    allRows,
  );
  assert.equal(agendas[0]["Kelas (opsional)"], "Kelas 10");
  assert.equal(agendas[0]["Tanggal"], "27 Desember 2026");

  const payments = paymentRowsForExport(
    [
      row("p1", "payments", {
        invoiceId: "723d0e09-894e-491f-a349-45a929b41f46",
        studentId,
        month: "2026-12",
        amount: 250000,
        method: "Transfer",
        date: "2026-12-26",
        receipt: "BB-20261226-ABCD1234",
        requestId: "req-1234567890abcdef",
        notes: "",
        voided: false,
      }),
    ],
    allRows,
  );
  assert.deepEqual(payments, [
    {
      Kuitansi: "BB-20261226-ABCD1234",
      Siswa: "Kevin",
      "Tanggal diterima": "26 Desember 2026",
      "Bulan SPP": "Desember 2026",
      "Nominal (Rp)": 250000,
      Metode: "Transfer",
      Catatan: "",
      Status: "Tercatat",
    },
  ]);
  const grid = await readBack(payments);
  assert.ok(!UUID.test(JSON.stringify(grid)), "tidak boleh ada UUID");
  assert.equal(grid[1][4], 250000);
});
