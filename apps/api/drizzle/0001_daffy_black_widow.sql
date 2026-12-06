PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_payments` (
	`id` text PRIMARY KEY NOT NULL,
	`qrId` text NOT NULL,
	`peyTransactionId` text NOT NULL,
	`webhookId` text NOT NULL,
	`amountCents` integer NOT NULL,
	`concept` text,
	`numRef` text,
	`datePaid` integer NOT NULL,
	`raw` text NOT NULL,
	`createdAt` integer NOT NULL,
	`simulated` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`qrId`) REFERENCES `qrs`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "positive_amount" CHECK("__new_payments"."amountCents" > 0 AND typeof("__new_payments"."amountCents") = 'integer')
);
--> statement-breakpoint
INSERT INTO `__new_payments`("id", "qrId", "peyTransactionId", "webhookId", "amountCents", "concept", "numRef", "datePaid", "raw", "createdAt", "simulated") SELECT "id", "qrId", "peyTransactionId", "webhookId", "amountCents", "concept", "numRef", "datePaid", "raw", "createdAt", "simulated" FROM `payments`;--> statement-breakpoint
DROP TABLE `payments`;--> statement-breakpoint
ALTER TABLE `__new_payments` RENAME TO `payments`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `payments_peyTransactionId_unique` ON `payments` (`peyTransactionId`);--> statement-breakpoint
CREATE UNIQUE INDEX `payments_webhookId_unique` ON `payments` (`webhookId`);--> statement-breakpoint
CREATE INDEX `payments_qr_date` ON `payments` (`qrId`,`datePaid`);--> statement-breakpoint
CREATE TABLE `__new_qrs` (
	`id` text PRIMARY KEY NOT NULL,
	`businessId` text NOT NULL,
	`type` text NOT NULL,
	`amountCents` integer NOT NULL,
	`concept` text,
	`peyQrId` text,
	`qrString` text NOT NULL,
	`expiresAt` integer,
	`walletStatus` text DEFAULT 'none' NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`createdAt` integer NOT NULL,
	`requestKey` text,
	FOREIGN KEY (`businessId`) REFERENCES `businesses`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "integer_cents" CHECK(typeof("__new_qrs"."amountCents") = 'integer'),
	CONSTRAINT "qr_rules" CHECK(("__new_qrs"."type" = 'generic' AND "__new_qrs"."amountCents" = 0 AND "__new_qrs"."concept" IS NULL AND "__new_qrs"."expiresAt" IS NULL) OR ("__new_qrs"."type" = 'custom' AND "__new_qrs"."amountCents" > 0 AND "__new_qrs"."concept" IS NOT NULL AND length(trim("__new_qrs"."concept")) > 0))
);
--> statement-breakpoint
INSERT INTO `__new_qrs`("id", "businessId", "type", "amountCents", "concept", "peyQrId", "qrString", "expiresAt", "walletStatus", "active", "createdAt", "requestKey") SELECT "id", "businessId", "type", "amountCents", "concept", "peyQrId", "qrString", "expiresAt", "walletStatus", "active", "createdAt", "requestKey" FROM `qrs`;--> statement-breakpoint
DROP TABLE `qrs`;--> statement-breakpoint
ALTER TABLE `__new_qrs` RENAME TO `qrs`;--> statement-breakpoint
CREATE UNIQUE INDEX `qrs_peyQrId_unique` ON `qrs` (`peyQrId`);--> statement-breakpoint
CREATE UNIQUE INDEX `qrs_requestKey_unique` ON `qrs` (`requestKey`);--> statement-breakpoint
CREATE INDEX `qrs_business` ON `qrs` (`businessId`);--> statement-breakpoint
CREATE UNIQUE INDEX `one_generic` ON `qrs` (`businessId`) WHERE "qrs"."type" = 'generic' AND "qrs"."active" = 1;