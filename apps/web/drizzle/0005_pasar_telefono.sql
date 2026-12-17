CREATE TABLE "pasar_partes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"codigo" text NOT NULL,
	"archivo" text NOT NULL,
	"parte" integer NOT NULL,
	"total" integer NOT NULL,
	"meta" text,
	"datos" text NOT NULL,
	"creada_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pasar_sesiones" (
	"codigo" text PRIMARY KEY NOT NULL,
	"expira" timestamp with time zone NOT NULL,
	"conectado" timestamp with time zone,
	"ip" text NOT NULL,
	"bytes" integer DEFAULT 0 NOT NULL,
	"creada_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pasar_partes" ADD CONSTRAINT "pasar_partes_codigo_pasar_sesiones_codigo_fk" FOREIGN KEY ("codigo") REFERENCES "public"."pasar_sesiones"("codigo") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pasar_partes_codigo_idx" ON "pasar_partes" USING btree ("codigo","creada_en");--> statement-breakpoint
CREATE INDEX "pasar_sesiones_ip_idx" ON "pasar_sesiones" USING btree ("ip","creada_en");--> statement-breakpoint
CREATE INDEX "pasar_sesiones_expira_idx" ON "pasar_sesiones" USING btree ("expira");