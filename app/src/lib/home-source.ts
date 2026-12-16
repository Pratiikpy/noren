// Builds a person's home realm from the template in gno/r/home: their package
// path, their address as owner, and their page content as the first content.

import { HOME_TEMPLATE } from "@/generated/home-template";
import { decodeHidden } from "./blocks";
import { config } from "./config";

export const TEMPLATE_PATH = "gno.land/r/nym-noren001/home";
/** The hub the template imports; a page imports the hub this app is configured for. */
const TEMPLATE_HUB = /"gno\.land\/r\/nym-noren001\/hub\/v\d+"/g;
const TEMPLATE_OWNER = 'var owner = address("g176nfw8ucuyrv7kpdzjqugx4zvuj8g2f8dwud5d") // noren:owner';
const CONTENT_RE = /\t\/\/ noren:content-begin\n[\s\S]*?\t\/\/ noren:content-end\n/;

export type HomeContent = {
  name: string;
  bio: string;
  avatar: string;
  theme: string;
  links: string; // tab and newline encoded, see encodeLinks
  social: string; // tab and newline encoded, see encodeSocials
  layout: string; // a LAYOUTS key, or "" for the default
  hidden: string; // hub blocks the page hides, comma-separated (blocks/v0, ADR-34)
};

/** A Go interpreted string literal for s. JSON escaping is valid Go escaping. */
export function goString(s: string): string {
  const ls = String.fromCharCode(0x2028);
  const ps = String.fromCharCode(0x2029);
  return JSON.stringify(s).split(ls).join("\\u2028").split(ps).join("\\u2029");
}

export function homePath(namespace: string): string {
  return `gno.land/r/${namespace}/home`;
}

/** The files of a home realm for namespace (a gno.land name or the owner's address). */
export function homeFiles(namespace: string, owner: string, content: HomeContent) {
  if (!/^[a-z0-9][a-z0-9_-]*$/.test(namespace)) throw new Error("invalid namespace");
  if (!/^g1[02-9ac-hj-np-z]{38}$/.test(owner)) throw new Error("invalid owner address");
  const path = homePath(namespace);
  if (!HOME_TEMPLATE.includes(TEMPLATE_OWNER)) throw new Error("home template has no owner marker");
  if (!CONTENT_RE.test(HOME_TEMPLATE)) throw new Error("home template has no content block");
  const args = [content.name, content.bio, content.avatar, content.theme, content.links, content.social, content.layout].map(goString).join(", ");
  // The template's init refuses a list blocks.Parse refuses (audit PAGE-4): check it the same way first.
  if (content.hidden && decodeHidden(content.hidden).length !== content.hidden.split(",").length) throw new Error("invalid hidden blocks");
  const block = "\t// noren:content-begin\n" + `\tpg = page.New(owner, homePath, ${args})\n` + `\thide = ${goString(content.hidden)}\n` + "\t// noren:content-end\n";
  const source = HOME_TEMPLATE
    .split(TEMPLATE_PATH).join(path)
    .replace(TEMPLATE_HUB, JSON.stringify(config.hubPath))
    .replace(TEMPLATE_OWNER, `var owner = address("${owner}") // noren:owner`)
    .replace(CONTENT_RE, () => block);
  return {
    path,
    files: [
      { name: "gnomod.toml", body: `module = "${path}"\ngno = "0.9"\nprivate = true\n` },
      { name: "home.gno", body: source },
    ],
  };
}

/**
 * Whether a deployed home.gno was built from the current template. The page
 * content block is ignored, since owners edit their content after deploying.
 * A home on an older template (for example one that imports an older hub) is
 * redeployed with the owner's current content when they next publish.
 */
export function isCurrentTemplate(deployed: string, namespace: string, owner: string): boolean {
  const blank = { name: "", bio: "", avatar: "", theme: "", links: "", social: "", layout: "", hidden: "" };
  const wanted = homeFiles(namespace, owner, blank).files[1].body.replace(CONTENT_RE, "");
  return deployed.replace(/\r\n/g, "\n").replace(CONTENT_RE, "") === wanted;
}
