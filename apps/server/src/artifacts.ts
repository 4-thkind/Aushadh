import PDFDocument from 'pdfkit';
import path from 'node:path';
import type { Context, LedgerRow } from '../../../packages/core/types';
import { ROOT } from './config';
export function directions(c: Context) {
  if (!c.timesPerDay || !c.durationDays)
    return {
      en: 'Directions not recorded. Follow the prescription.',
      hi: 'निर्देश दर्ज नहीं हैं। पर्चे के अनुसार लें।',
    };
  const food = {
    unspecified: '',
    after: ', after food',
    before: ', before food',
    with: ', with food',
  }[c.food];
  const hi = { unspecified: '', after: ', खाने के बाद', before: ', खाने से पहले', with: ', खाने के साथ' }[
    c.food
  ];
  return {
    en: `${c.timesPerDay} time(s) daily for ${c.durationDays} day(s)${food}.`,
    hi: `दिन में ${c.timesPerDay} बार, ${c.durationDays} दिन${hi}।`,
  };
}
export async function labelPdf(row: LedgerRow, thermal = false): Promise<Buffer> {
  const p = row.payload,
    c = p.context!,
    d = p.drug!,
    f = p.candidate!.fields;
  const doc = new PDFDocument({
    size: thermal ? [141.73, 70.87] : 'A5',
    margin: thermal ? 5 : 30,
    info: { Title: `Aushadh dispensing record ${p.id}` },
  });
  const chunks: Buffer[] = [];
  doc.on('data', (b) => chunks.push(b));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  doc.registerFont('Hindi', path.join(ROOT, 'data/fonts/NotoSansDevanagari.ttf'));
  const dir = directions(c);
  if (thermal) {
    doc.font('Helvetica-Bold').fontSize(7).text('AUSHADH | DISPENSING SUMMARY');
    doc
      .moveDown(0.2)
      .fontSize(8)
      .text(`${d.name} ${f.strength?.value ?? d.strength}`);
    doc
      .font('Helvetica')
      .fontSize(6)
      .text(`Qty ${f.quantity!.value.amount} ${f.quantity!.value.unit} | ${f.batch!.value}`);
    doc.text(`Exp ${f.expiry!.value} | ${row.rowHash.slice(0, 8)}`);
    doc.text('See full A5 label and original pack.');
    if (p.override) doc.fontSize(5).text('Dispensed after pharmacist review');
  } else {
    doc.fillColor('#214e3b').font('Hindi').fontSize(22).text('औषध  /  AUSHADH');
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#546059')
      .text('DISPENSING RECORD · Supplement to the original pack');
    doc.moveDown(2);
    doc
      .fillColor('#162c23')
      .font('Helvetica-Bold')
      .fontSize(20)
      .text(`${d.name} ${f.strength?.value ?? d.strength}`);
    doc.font('Helvetica').fontSize(10).text(d.generic);
    doc.moveDown();
    doc.font('Hindi');
    if (c.patient) doc.text(`Patient: ${c.patient}`);
    doc.fontSize(12).text(dir.en);
    if (c.language === 'hi') doc.font('Hindi').fontSize(12).text(dir.hi);
    doc.font('Hindi').fontSize(10).moveDown();
    doc.text(
      `Quantity: ${f.quantity!.value.amount} ${f.quantity!.value.unit}${f.quantity!.value.unit === 'strip' ? ` (${f.quantity!.value.amount * c.packSize!} units; pack checked by operator)` : ''}`,
    );
    doc.text(`Batch: ${f.batch!.value}    Expiry: ${f.expiry!.value}`);
    doc.text(`Date: ${p.createdAt.slice(0, 10)}    Operator: ${c.operator}`);
    if (c.prescriber) doc.text(`Prescriber: ${c.prescriber}`);
    if (c.prescriberAddress) doc.text(`Prescriber address: ${c.prescriberAddress}`);
    if (c.prescriptionRef) doc.text(`Prescription: ${c.prescriptionRef}`);
    doc.moveDown();
    if (d.schedule !== 'OTC') {
      if (doc.y + 88 > doc.page.height - doc.page.margins.bottom) doc.addPage();
      const y = doc.y;
      doc.font('Helvetica');
      const warning =
        d.schedule === 'H1'
          ? 'SCHEDULE H1 PRESCRIPTION DRUG — CAUTION\nIt is dangerous to take this preparation except in accordance with the medical advice. Not to be sold by retail without the prescription of a Registered Medical Practitioner.'
          : `SCHEDULE ${d.schedule} PRESCRIPTION DRUG — CAUTION\nNot to be sold by retail without the prescription of a Registered Medical Practitioner.`;
      doc.strokeColor('#a33d32').rect(30, y, 359, 78).stroke();
      doc
        .fillColor('#8b3029')
        .fontSize(9)
        .text(warning, 39, y + 10, { width: 341 });
      doc.y = y + 88;
    }
    doc.font('Hindi');
    if (p.override)
      doc
        .fillColor('#8b3029')
        .text(`Dispensed after pharmacist review. Reason: ${p.override.reason}`);
    doc
      .fillColor('#546059')
      .fontSize(8)
      .moveDown()
      .text(`Record ${p.id}\nAudit ${row.rowHash}\nRule set ${p.verdict!.ruleSetHash}`);
    doc
      .moveDown()
      .text(
        'Prototype record. Catalog and translations require professional review before operational use. This document does not replace the manufacturer label or a prescription.',
      );
  }
  doc.end();
  return done;
}
export function csvCell(v: unknown) {
  let s = String(v ?? '');
  if (/^[=+@\-\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replaceAll('"', '""') + '"';
}
export function registerCsv(rows: LedgerRow[]) {
  const headers = [
    'record_id',
    'date',
    'patient',
    'prescriber',
    'prescriber_address',
    'prescription_reference',
    'drug',
    'strength',
    'schedule',
    'quantity',
    'unit',
    'batch',
    'expiry',
    'operator',
    'decision',
    'retracted',
    'audit_hash',
  ];
  return (
    '\uFEFF' +
    [
      headers.map(csvCell).join(','),
      ...rows.map((r) => {
        const p = r.payload,
          c = p.context!,
          f = p.candidate!.fields;
        return [
          p.id,
          p.createdAt,
          c.patient,
          c.prescriber,
          c.prescriberAddress,
          c.prescriptionRef,
          p.drug!.name,
          f.strength?.value ?? p.drug!.strength,
          p.drug!.schedule,
          f.quantity!.value.amount,
          f.quantity!.value.unit,
          f.batch!.value,
          f.expiry!.value,
          c.operator,
          p.override ? 'OVERRIDDEN' : p.verdict!.severity,
          r.retracted ? 'yes' : 'no',
          r.rowHash,
        ]
          .map(csvCell)
          .join(',');
      }),
    ].join('\r\n')
  );
}
