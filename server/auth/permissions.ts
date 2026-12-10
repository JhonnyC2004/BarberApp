import { createAccessControl } from "better-auth/plugins/access";
import { adminAc, defaultStatements } from "better-auth/plugins/admin/access";

export const ac = createAccessControl(defaultStatements);

export const roles = {
  ADMIN: ac.newRole({ ...adminAc.statements }),
  BARBER: ac.newRole({}),
  CLIENT: ac.newRole({}),
};
