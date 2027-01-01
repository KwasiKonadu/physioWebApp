"use client";
// Ellipsis menu for a patient table row: edit, admit / discharge from ward, record vitals, make assessment, book appointment, new invoice.
// Each action is permission-gated, mirroring the buttons on the patient profile.
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AtomIcon } from "@/components/atoms/icon";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { PERMS } from "@/lib/constants";
import { fullName } from "@/lib/format";
import { hasPermission, useAuthStore, useUIStore } from "@/stores/app-store";
import { AdmissionPanel } from "../admissions/Admission";
import { BookingDialog } from "../appointments/BookingDialog";
import { useTherapists as useAppointmentTherapists } from "../appointments/appointments-shared";
import { useCanRecordVitals } from "../vitals/hooks";
import { RecordVitalsPanel } from "../vitals/RecordVitalsPanel";
import { EditPatientDialog } from "./EditPatientDialog";
import { usePatient, type PatientListItem } from "./hooks";

export function PatientRowActions({ patient }: { patient: PatientListItem }) {
  const user = useAuthStore((s) => s.user);
  const navigate = useUIStore((s) => s.navigate);
  const queryClient = useQueryClient();
  const canManage = hasPermission(user, PERMS.patientsManage);
  const canClinical = hasPermission(user, PERMS.clinicalManage);
  const canBook = hasPermission(user, PERMS.appointmentsManage);
  const canBill = hasPermission(user, PERMS.billingManage);

  const [editOpen, setEditOpen] = useState(false);
  const [bookingOpen, setBookingOpen] = useState(false);
  const [wardOpen, setWardOpen] = useState(false);
  const [vitalsOpen, setVitalsOpen] = useState(false);
  const canVitals = useCanRecordVitals();
  // the list item has no full record; load it only once edit is requested
  const full = usePatient(editOpen ? patient.id : null);
  const therapists = useAppointmentTherapists();

  const name = fullName({ firstName: patient.firstName, middleName: patient.middleName, lastName: patient.lastName });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["patients"] });
    void queryClient.invalidateQueries({ queryKey: ["patient", patient.id] });
  };

  if (!canManage && !canClinical && !canBook && !canBill) return null;

  return (
    <div onClick={(e) => e.stopPropagation()}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="h-9 w-9" aria-label={`Actions for ${name}`}>
            <AtomIcon name="EllipsisVertical" className="h-5 w-5 stroke-[3]" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {canManage ? (
            <DropdownMenuItem onSelect={() => setEditOpen(true)}>
              <AtomIcon name="UserPen" className="mr-2 h-4 w-4" /> Edit patient
            </DropdownMenuItem>
          ) : null}
          {canManage || canClinical ? (
            <DropdownMenuItem onSelect={() => setWardOpen(true)}>
              <AtomIcon name={patient.admission ? "LogOut" : "BedDouble"} className="mr-2 h-4 w-4" />
              {patient.admission ? "Discharge from ward" : "Admit patient"}
            </DropdownMenuItem>
          ) : null}
          {canVitals ? (
            <DropdownMenuItem onSelect={() => setVitalsOpen(true)}>
              <AtomIcon name="HeartPulse" className="mr-2 h-4 w-4" /> Record vitals
            </DropdownMenuItem>
          ) : null}
          {canClinical ? (
            <DropdownMenuItem onSelect={() => navigate("assessments", { patientId: patient.id, newAssessment: true })}>
              <AtomIcon name="ClipboardPlus" className="mr-2 h-4 w-4" /> Make assessment
            </DropdownMenuItem>
          ) : null}
          {canBook ? (
            <DropdownMenuItem onSelect={() => setBookingOpen(true)}>
              <AtomIcon name="CalendarPlus" className="mr-2 h-4 w-4" /> Book appointment
            </DropdownMenuItem>
          ) : null}
          {canBill ? (
            <DropdownMenuItem onSelect={() => navigate("billing", { patientId: patient.id, focusTab: "invoices" })}>
              <AtomIcon name="Receipt" className="mr-2 h-4 w-4" /> New invoice
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      {editOpen && full.data ? (
        <EditPatientDialog open={editOpen} onOpenChange={setEditOpen} patient={full.data.patient} onSaved={refresh} />
      ) : null}
      {vitalsOpen ? <RecordVitalsPanel patientId={patient.id} patientName={name} onClose={() => setVitalsOpen(false)} /> : null}
      {wardOpen ? (
        <AdmissionPanel patientId={patient.id} stay={patient.admission} onClose={() => setWardOpen(false)} />
      ) : null}
      {bookingOpen ? (
        <BookingDialog
          open={bookingOpen}
          onOpenChange={(o) => { setBookingOpen(o); if (!o) refresh(); }}
          presetPatientId={patient.id}
          therapists={therapists.data || []}
        />
      ) : null}
    </div>
  );
}
