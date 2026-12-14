CREATE TABLE "suscripciones_mp" (
	"preapproval" text PRIMARY KEY NOT NULL,
	"usuario" text NOT NULL,
	"creada_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "suscripciones_mp_usuario_idx" ON "suscripciones_mp" USING btree ("usuario");