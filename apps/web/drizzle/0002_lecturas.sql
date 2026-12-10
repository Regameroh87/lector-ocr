CREATE TABLE "lecturas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario" text NOT NULL,
	"tipo" text NOT NULL,
	"plan" text NOT NULL,
	"costo_usd" numeric(12, 6) DEFAULT '0' NOT NULL,
	"creada_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "lecturas_usuario_idx" ON "lecturas" USING btree ("usuario","creada_en");--> statement-breakpoint
CREATE INDEX "lecturas_plan_idx" ON "lecturas" USING btree ("plan","creada_en");