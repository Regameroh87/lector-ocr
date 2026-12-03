import { AuthView } from "@clerk/expo/native-components";

// Pantalla de ingreso: la UI nativa de Clerk (mismo usuario que en la web).
export default function Ingresar() {
  return <AuthView isDismissible={false} />;
}
