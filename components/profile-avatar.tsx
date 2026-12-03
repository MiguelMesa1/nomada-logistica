import Image from "next/image";
import Link from "next/link";
import { Check } from "lucide-react";
import { saveProfileAvatar, saveProfileName, switchLogisticsRole } from "@/app/logistics-actions";
import { PasswordForm } from "@/components/password-form";
import { Button } from "@/components/ui/button";
import { avatarImage, avatars } from "@/lib/avatars";
import { profileNameMaxLength, roles, type LogisticsProfile } from "@/lib/logistics";

export function ProfileAvatar({ profile }: { profile: LogisticsProfile }) {
  const avatar = avatars.find(({ id }) => id === profile.avatar_id);
  const initials = profile.name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toLocaleUpperCase("es-CO");
  return avatar
    ? <Image className="avatar avatar-character" src={avatarImage(avatar.id)} alt="" width={40} height={40} unoptimized />
    : <span className="avatar" aria-hidden="true">{initials}</span>;
}

export function ProfileSettings({ profile, passwordError, choosingPhoto }: { profile: LogisticsProfile; passwordError: boolean; choosingPhoto: boolean }) {
  return <div className="profile-settings">
    <form action={saveProfileName} className="profile-name-form" key={profile.name}>
      <ProfileAvatar profile={profile} />
      <label>Nombre visible
        <input name="name" type="text" autoComplete="name" defaultValue={profile.name} maxLength={profileNameMaxLength} required />
      </label>
      <Button type="submit">Guardar nombre</Button>
    </form>
    {profile.assignedRoles && profile.assignedRoles.length > 1 ? <form action={switchLogisticsRole} className="profile-name-form" key={profile.role}>
      <label>Rol activo<select name="role" defaultValue={profile.role}>
        {profile.assignedRoles.map((role) => <option value={role} key={role}>{roles[role]}</option>)}
      </select></label>
      <Button type="submit">Cambiar de rol</Button>
    </form> : null}
    {profile.role === "administrador" ? <PasswordForm expanded={passwordError} /> : null}
    {choosingPhoto ? <AvatarPicker profile={profile} /> : <div>
      <Link className="button button-outline" href="/?modulo=perfil&editarFoto=1#foto-de-perfil" prefetch={false}>Cambiar foto de perfil</Link>
    </div>}
  </div>;
}

function AvatarPicker({ profile }: { profile: LogisticsProfile }) {
  return <form action={saveProfileAvatar} className="avatar-picker" id="foto-de-perfil">
    <fieldset>
      <legend>Elige tu animal motociclista</legend>
      <AvatarOptions selected={profile.avatar_id} />
    </fieldset>
    <div className="log-links"><Button type="submit">Guardar foto</Button>
      <Link href="/?modulo=perfil" className="button button-outline" prefetch={false}>Cancelar</Link></div>
  </form>;
}

export function AvatarOptions({ selected }: { selected?: number | null }) {
  return <div className="avatar-grid">
    {avatars.map(({ id, name }) => <label className="avatar-option" key={id}>
      <input type="radio" name="avatar" value={id} defaultChecked={selected === id} required />
      <span className="avatar-option-card">
        <Check className="avatar-check" size={17} aria-hidden="true" />
        <Image src={avatarImage(id)} alt="" width={96} height={96} unoptimized />
        <span>{name}</span>
      </span>
    </label>)}
  </div>;
}
