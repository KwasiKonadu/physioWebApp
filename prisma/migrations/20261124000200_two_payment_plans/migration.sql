-- Payment plans are now PAYG and PACKAGE only. Insurance is a discount (the patient's PatientInsurance row
-- is kept), so patients who were on the old INSURANCE plan become pay-as-you-go.
UPDATE "Patient" SET "paymentArrangement" = 'PAYG' WHERE "paymentArrangement" = 'INSURANCE';
