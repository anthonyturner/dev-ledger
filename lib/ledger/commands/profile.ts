import type { Command } from "../command";
import { text } from "../../domain/validate";

export const updateProfile: Command = {
  type: "profile",
  async execute(tx, input) {
    await tx.run("UPDATE profile SET name = ?, email = ? WHERE id = 1", [text(input.name, "Your name"), text(input.email, "Your email", false)]);
  },
};
