export type AttendanceRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

export interface AttendanceRequest {
  id: string;
  employeeId: string;
  date: string;
  /** Requested times; null keeps what is recorded. */
  checkIn: string | null;
  checkOut: string | null;
  reason: string;
  status: AttendanceRequestStatus;
  decidedAt: string | null;
  remark: string | null;
  createdAt: string;
  employee: { id: string; employeeCode: string; firstName: string; lastName: string; department: { name: string } | null };
  approver: { id: string; firstName: string; lastName: string } | null;
  /** What is recorded for that day now. */
  current: { status: string; checkIn: string | null; checkOut: string | null } | null;
}

export interface AttendanceRequestPayload {
  date: string;
  checkIn?: string;
  checkOut?: string;
  reason: string;
}
