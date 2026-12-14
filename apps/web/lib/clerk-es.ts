import { esES } from "@clerk/localizations";

// Clerk trae español de España (y algún texto en inglés). Lo que se ve al entrar y al registrarse va con voseo.
export const localizacionClerk = {
  ...esES,
  formFieldInputPlaceholder__emailAddress: "Tu correo electrónico",
  formFieldInputPlaceholder__emailAddress_username: "Tu correo o nombre de usuario",
  formFieldInputPlaceholder__password: "Tu contraseña",
  formFieldInputPlaceholder__signUpPassword: "Creá una contraseña",
  formFieldInputPlaceholder__firstName: "Tu nombre",
  formFieldInputPlaceholder__lastName: "Tu apellido",
  formFieldInputPlaceholder__username: "Tu nombre de usuario",
  signIn: {
    ...esES.signIn,
    start: { ...esES.signIn?.start, title: "Entrá a Papelito", subtitle: "Con tu cuenta de Google o tu correo", actionText: "¿No tenés cuenta?", actionLink: "Registrate" },
  },
  signUp: {
    ...esES.signUp,
    start: { ...esES.signUp?.start, title: "Creá tu cuenta", subtitle: "La misma cuenta sirve en la web y en el teléfono", actionText: "¿Ya tenés cuenta?", actionLink: "Entrá" },
  },
};
