import { KeyRound } from "lucide-react";
import { saveLogisticsPassword } from "@/app/logistics-actions";
import { Button } from "@/components/ui/button";
import type { LogisticsProfile } from "@/lib/logistics";

export function PasswordForm({ users, expanded }: { users?: LogisticsProfile[]; expanded?: boolean }) {
  const action = saveLogisticsPassword.bind(null, users ? "administracion" : "perfil");
  const form = <form action={action} className={users ? "admin-form" : "admin-form log-password-form"}>
      {users ? <label>Usuario<select name="usuario" defaultValue="" required>
        <option value="" disabled>Selecciona un usuario</option>
        {users.map((user) => <option key={user.id} value={user.id}>{user.name}{user.active ? "" : " (suspendido)"}</option>)}
      </select></label> : null}
      <label>Tu contraseña actual
        <input name="actual" type="password" autoComplete="current-password" maxLength={1024} required />
      </label>
      <label>Contraseña nueva
        <input name="nueva" type="password" autoComplete="new-password" minLength={8} maxLength={72} aria-describedby="new-password-rules" required />
        <small id="new-password-rules" className="muted">Mínimo 8 caracteres, una mayúscula y un carácter especial.</small>
      </label>
      <label>Confirmar contraseña nueva
        <input name="confirmacion" type="password" autoComplete="new-password" minLength={8} maxLength={72} required />
      </label>
      <Button type="submit">Guardar contraseña</Button>
    </form>;
  return users ? form : <details id="cambiar-clave" className="log-filter-panel log-password" open={expanded || undefined}>
    <summary><KeyRound size={16} aria-hidden="true" />Cambiar contraseña</summary>
    {form}
  </details>;
}
