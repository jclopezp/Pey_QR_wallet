CREATE TABLE `businesses` (
	`id` text PRIMARY KEY NOT NULL,
	`userId` text NOT NULL,
	`name` text,
	`logoUrl` text,
	`color` text,
	`peyBankAccountId` text,
	`bankAlias` text,
	`bankHolderName` text,
	`bankHolderType` text,
	`clabeLast4` text,
	`bankAccountStatus` text DEFAULT 'none' NOT NULL,
	`bankAccountStatusUpdatedAt` integer,
	FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `businesses_userId_unique` ON `businesses` (`userId`);--> statement-breakpoint
CREATE UNIQUE INDEX `businesses_peyBankAccountId_unique` ON `businesses` (`peyBankAccountId`);--> statement-breakpoint
CREATE TABLE `payments` (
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
	CONSTRAINT "positive_amount" CHECK("payments"."amountCents" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `payments_peyTransactionId_unique` ON `payments` (`peyTransactionId`);--> statement-breakpoint
CREATE UNIQUE INDEX `payments_webhookId_unique` ON `payments` (`webhookId`);--> statement-breakpoint
CREATE INDEX `payments_qr_date` ON `payments` (`qrId`,`datePaid`);--> statement-breakpoint
CREATE TABLE `qrs` (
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
	CONSTRAINT "qr_rules" CHECK(("qrs"."type" = 'generic' AND "qrs"."amountCents" = 0 AND "qrs"."concept" IS NULL AND "qrs"."expiresAt" IS NULL) OR ("qrs"."type" = 'custom' AND "qrs"."amountCents" > 0 AND length(trim("qrs"."concept")) > 0))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `qrs_peyQrId_unique` ON `qrs` (`peyQrId`);--> statement-breakpoint
CREATE UNIQUE INDEX `qrs_requestKey_unique` ON `qrs` (`requestKey`);--> statement-breakpoint
CREATE INDEX `qrs_business` ON `qrs` (`businessId`);--> statement-breakpoint
CREATE UNIQUE INDEX `one_generic` ON `qrs` (`businessId`) WHERE "qrs"."type" = 'generic' AND "qrs"."active" = 1;--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`userId` text NOT NULL,
	`expiresAt` integer NOT NULL,
	`createdAt` integer NOT NULL,
	FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `sessions_user` ON `sessions` (`userId`);--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`passwordHash` text NOT NULL,
	`createdAt` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);--> statement-breakpoint
CREATE TABLE `webhook_events` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`receivedAt` integer NOT NULL,
	`outcome` text NOT NULL
);
