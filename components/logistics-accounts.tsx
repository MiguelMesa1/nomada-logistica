import { ChevronDown, UserPlus } from "lucide-react";
import { createLogisticsUser, saveLogisticsUser } from "@/app/logistics-actions";
import { PasswordForm } from "@/components/password-form";
import { PasswordInput } from "@/components/password-input";
import { AvatarOptions, ProfileAvatar } from "@/components/profile-avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { profileNameMaxLength, roles, type LogisticsProfile } from "@/lib/logistics";

const roleOptions = Object.entries(roles).map(([id, label]) => <option key={id} value={id}>{label}</option>);

function RoleFields({ profile }: { profile?: LogisticsProfile }) {
  return <>
    <label>Rol principal<select name="role" defaultValue={profile?.role ?? ""} required>
      <option value="" disabled>Selecciona un rol</option>{roleOptions}
    </select></label>
    <fieldset className="log-role-options">
      <legend>Roles adicionales</legend>
      {Object.entries(roles).map(([id, label]) => <label className="check" key={id}>
        <input type="checkbox" name="extraRoles" value={id} defaultChecked={profile?.extra_roles?.some((role) => role === id)} />{label}
      </label>)}
    </fieldset>
  </>;
}

export function LogisticsAccounts({ users, actorId, demo }: { users: LogisticsProfile[]; actorId: string; demo: boolean }) {
  const editableUsers = users.filter((user) => !user.self_managed || user.id === actorId);
  return <>
    <Card id="crear-usuario" className="log-account-card">
      <CardHeader>
        <div className="log-account-title"><span><UserPlus size={21} aria-hidden="true" /></span>
          <div><CardTitle>Crear usuario</CardTitle><CardDescription>Asigna los roles y elige la foto de perfil.</CardDescription></div>
        </div>
      </CardHeader>
      <CardContent>
        <form action={createLogisticsUser} className="log-account-form">
          <div className="admin-form log-account-fields">
            <label>Nombre completo<input name="name" maxLength={profileNameMaxLength} autoComplete="off" required /></label>
            <label>Correo electrónico<input name="email" type="email" maxLength={254} autoComplete="off" required /></label>
            <div className="login-field">
              <label htmlFor="account-password">Contraseña inicial</label>
              <PasswordInput id="account-password" name="password" autoComplete="new-password" minLength={8} maxLength={72} aria-describedby="account-password-rules" required />
              <small id="account-password-rules" className="muted">Mínimo 8 caracteres, una mayúscula y un carácter especial.</small>
            </div>
            <RoleFields />
          </div>
          <details className="log-filter-panel log-account-avatars">
            <summary>Foto de perfil <span className="muted">20 personajes</span><ChevronDown className="log-chevron" size={16} aria-hidden="true" /></summary>
            <fieldset aria-label="Foto de perfil"><AvatarOptions selected={1} /></fieldset>
          </details>
          <Button type="submit"><UserPlus size={16} aria-hidden="true" /> Crear usuario</Button>
        </form>
      </CardContent>
    </Card>
    {!demo && editableUsers.length > 0 ? <Card id="cambiar-clave" className="log-account-card">
      <CardHeader>
        <CardTitle>Cambiar contraseña de un usuario</CardTitle>
        <CardDescription>Elige la cuenta e ingresa tu propia contraseña para autorizar el cambio.</CardDescription>
      </CardHeader>
      <CardContent><PasswordForm users={editableUsers} /></CardContent>
    </Card> : null}
    <Card>
      <CardHeader><div><CardTitle>Usuarios y roles</CardTitle><CardDescription>Accesos del portal y la aplicación instalada.</CardDescription></div></CardHeader>
      <CardContent>
        {users.map((user) => <div key={user.id}>
          <div className="log-account-row">
            <ProfileAvatar profile={user} />
            <div><strong>{user.name}</strong>{user.email ? <small>{user.email}</small> : null}</div>
            <span className="muted">{[user.role, ...(user.extra_roles ?? [])].map((role) => roles[role]).join(" · ")}</span>
            <span className={user.active ? "log-badge log-badge-success" : "log-badge log-badge-muted"}>{user.active ? "Activo" : "Suspendido"}</span>
          </div>
          {!demo && (!user.self_managed || user.id === actorId) ? <details className="log-filter-panel log-account-edit">
            <summary>Editar acceso de {user.name}<ChevronDown className="log-chevron" size={16} aria-hidden="true" /></summary>
            <form action={saveLogisticsUser} className="admin-form" key={JSON.stringify([user.name, user.role, user.extra_roles, user.active])}>
              <input type="hidden" name="id" value={user.id} />
              <label>Nombre<input name="name" defaultValue={user.name} maxLength={profileNameMaxLength} required /></label>
              <RoleFields profile={user} />
              <label className="check"><input type="checkbox" name="active" defaultChecked={user.active} /> Acceso activo</label>
              <Button type="submit">Guardar acceso</Button>
            </form>
          </details> : null}
        </div>)}
        {demo ? null : <details className="log-filter-panel log-account-edit">
          <summary>Actualizar o vincular un acceso existente<ChevronDown className="log-chevron" size={16} aria-hidden="true" /></summary>
          <form action={saveLogisticsUser} className="admin-form">
            <label>ID de InsForge Auth<input name="id" required /></label>
            <label>Nombre<input name="name" maxLength={profileNameMaxLength} required /></label>
            <RoleFields />
            <label className="check"><input type="checkbox" name="active" defaultChecked /> Acceso activo</label>
            <Button type="submit">Actualizar usuario</Button>
          </form>
        </details>}
      </CardContent>
    </Card>
  </>;
}
