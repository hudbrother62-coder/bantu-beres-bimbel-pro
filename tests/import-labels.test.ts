import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "../db/schema";
import { register, authenticate } from "../lib/auth";
import { saveRecord, bulkImport, allRows } from "../lib/service";

test("impor kelas header manusia + nama program/pengajar, 43 baris", async () => {
  const pg = new PGlite();
  const db = drizzle(pg, { schema });
  await migrate(db, { migrationsFolder: "./db/migrations" });
  const token = await register(
    {
      name: "Pemilik QA",
      email: "impor@example.test",
      username: "imporqa",
      password: "password-qa-123",
      business: "Bimbel QA",
    },
    db,
  );
  const u = (await authenticate(token, db))!.user;
  const program = await saveRecord(db, u, "programs", {
    name: "Jilid",
    subject: "Jilid",
    level: "SD",
    fee: 100000,
    honor: 20000,
  });
  const teacher = await saveRecord(db, u, "teachers", {
    name: "Sri Wahyu Pujaningtyas",
    phone: "081234567890",
  });
  const days = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
  const rows = Array.from({ length: 43 }, (_, i) => ({
    "Nama kelas": i === 0 ? "Kelas 2 Senin" : `Kelas 2 ${days[i % 6]} ${i + 1}`,
    Program: "Jilid",
    Pengajar: "Sri Wahyu Pujaningtyas",
    Jenis: "Privat",
    "Kapasitas siswa": 10,
    "Lokasi / tautan pertemuan": "Ruang A",
    "Hari (pisahkan koma)": days[i % 6],
    "Jam mulai": "15:00",
    "Jam selesai": "16:00",
  }));
  assert.equal(await bulkImport(db, u, "classes", rows), 43);
  const classes = (await allRows(db, u)).filter((r) => r.kind === "classes");
  assert.equal(classes.length, 43);
  assert.ok(classes.every((r) => r.data.programId === program.id));
  assert.ok(classes.every((r) => r.data.teacherId === teacher.id));
  assert.ok(classes.some((r) => r.data.name === "Kelas 2 Senin"));
});
