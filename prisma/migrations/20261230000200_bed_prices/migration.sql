-- Nightly bed prices. A ward has a price; a bed may override it; a stay keeps the price it was admitted at.
ALTER TABLE "Ward" ADD COLUMN "rateCents" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Bed" ADD COLUMN "rateCents" INTEGER;
ALTER TABLE "Admission" ADD COLUMN "rateCents" INTEGER;
