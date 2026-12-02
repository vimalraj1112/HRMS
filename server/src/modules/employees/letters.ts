import PDFDocument from 'pdfkit';
import { AuditAction } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { recordAudit, type RequestMeta } from '../../services/audit.service';
import { ApiError } from '../../utils/ApiError';
import { companyName } from '../email/email.service';

export type LetterType = 'employment' | 'experience' | 'relieving';

const TITLES: Record<LetterType, string> = {
  employment: 'Employment Certificate',
  experience: 'Experience Letter',
  relieving: 'Relieving Letter',
};

const longDate = (value: Date): string =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(value);

/** Letter wording. Names are used instead of pronouns so the text fits everyone. */
function paragraphs(type: LetterType, input: { name: string; code: string; role: string; department: string; company: string; joining: Date; exit: Date | null }): string[] {
  const role = input.role ? ` as ${input.role}` : '';
  const department = input.department ? ` in the ${input.department} department` : '';
  if (type === 'employment') {
    return [
      `This is to certify that ${input.name} (employee code ${input.code}) has been employed with ${input.company} since ${longDate(input.joining)}${role}${department}, and continues to be employed with us as of the date of this letter.`,
      'This certificate is issued on request for whatever purpose it may serve.',
    ];
  }
  const exit = input.exit ? longDate(input.exit) : '';
  if (type === 'experience') {
    return [
      `This is to certify that ${input.name} (employee code ${input.code}) was employed with ${input.company} from ${longDate(input.joining)} to ${exit}${role}${department}.`,
      `During this period, ${input.name} carried out the responsibilities of the role with sincerity and professionalism.`,
      `We thank ${input.name} for the contributions made to the organisation and wish every success in the future.`,
    ];
  }
  return [
    `This is to confirm that ${input.name} (employee code ${input.code}), who worked with ${input.company}${role}${department} from ${longDate(input.joining)}, has been relieved of all duties with effect from the close of business on ${exit}.`,
    'All dues have been settled as per company policy, subject to the full and final settlement.',
    `We wish ${input.name} the very best for the future.`,
  ];
}

export async function buildLetter(employeeId: string, type: LetterType, actor: { id: string; email: string }, meta: RequestMeta) {
  const employee = await prisma.employee.findUnique({
    where: { id: employeeId },
    select: {
      employeeCode: true,
      firstName: true,
      middleName: true,
      lastName: true,
      joiningDate: true,
      exitDate: true,
      designation: { select: { name: true } },
      department: { select: { name: true } },
    },
  });
  if (!employee) throw ApiError.notFound('Employee record not found');
  if (type !== 'employment' && !employee.exitDate) {
    throw ApiError.unprocessable('Set the last working day (start an exit) before issuing this letter');
  }

  const company = await companyName();
  const name = [employee.firstName, employee.middleName, employee.lastName].filter(Boolean).join(' ');
  const body = paragraphs(type, {
    name,
    code: employee.employeeCode,
    role: employee.designation?.name ?? '',
    department: employee.department?.name ?? '',
    company,
    joining: employee.joiningDate,
    exit: employee.exitDate,
  });

  const doc = new PDFDocument({ size: 'A4', margin: 64, info: { Title: `${TITLES[type]} - ${name}`, Author: company } });
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));

  doc.fillColor('#0c6849').font('Helvetica-Bold').fontSize(18).text(company);
  doc.moveDown(0.2).strokeColor('#a7e0c6').lineWidth(1).moveTo(64, doc.y).lineTo(531, doc.y).stroke();
  doc.moveDown(1.5).fillColor('#0f172a').font('Helvetica').fontSize(11).text(`Date: ${longDate(new Date())}`, { align: 'right' });
  doc.moveDown(2).font('Helvetica-Bold').fontSize(14).text(TITLES[type].toUpperCase(), { align: 'center' });
  doc.moveDown(0.5).font('Helvetica').fontSize(11).text(type === 'employment' ? 'TO WHOMSOEVER IT MAY CONCERN' : `Ref: ${employee.employeeCode}`, { align: 'center' });
  doc.moveDown(2);
  for (const paragraph of body) doc.text(paragraph, { align: 'justify', lineGap: 4 }).moveDown(1);
  doc.moveDown(3).font('Helvetica-Bold').text(`For ${company}`);
  doc.moveDown(3).font('Helvetica').text('Authorised Signatory');
  doc.text('Human Resources');
  doc.end();

  const buffer = await done;
  await recordAudit({
    userId: actor.id,
    userEmail: actor.email,
    action: AuditAction.REPORT_EXPORT,
    entity: 'Employee',
    entityId: employeeId,
    meta,
    newValue: { letter: type },
  });

  const safeName = name.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return { buffer, filename: `${type}-letter-${employee.employeeCode}-${safeName}.pdf` };
}
