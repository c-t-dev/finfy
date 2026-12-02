ALTER TABLE "transactions" ADD COLUMN "imported_paid_installments" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "original_purchase_date" date;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "original_purchase_amount_minor" bigint;