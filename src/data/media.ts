/* Imagery and social assets used across the clone (hotlinked from bravera.bank). */

const B = "https://bravera.bank";
export const ext = (path: string) => `${B}${path}`;

export const IMG = {
  hero1: ext("/assets/files/Mej4uTjf/WEB-053-0926%20New%20Homepage%20Hero%20VER-TECH%20553x532.png"),
  heroIcon1: ext("/assets/files/JP71KjxD/Building%20Communities%20-%20White.png"),
  hero2: ext("/assets/files/Y5nnfQ6I/WEB-053-0626%20New%20Homepage%20Hero%20AG%20553x532.png"),
  heroIcon2: ext("/assets/files/IhlRhiTy/Handshake%20-%20White.png"),
  hero3: ext("/assets/files/7dhU3iYy/WEB-053-0626%20New%20Homepage%20Hero%20DEPOSITS%20553x532.png"),
  heroIcon3: ext("/assets/files/bdxEFeHa/Cash%20-%20White.png"),
  subCircle: ext("/assets/files/9i4d5fwz/WEB-041-0726%20Sub%20Ad%20Building%20Communities%20670x670.png"),
  bank: ext("/assets/files/IhmorJXD/WEB-056-0926%20Homepage%20Entity%20Images%20BNK%20600x700.jpg"),
  insurance: ext("/assets/files/0fTxwcDt/WEB-056-0926%20Homepage%20Entity%20Images%20INS%20600x700.jpg"),
  wealth: ext("/assets/files/9rAJLS1D/WEB-056-0926%20Homepage%20Entity%20Images%20WEL%20600x700.jpg"),
  refer: ext("/assets/files/i54r9b3s/DSC_0156%20EDIT%20VIN%20CUTOUT%202.png"),
  retirement: ext("/assets/files/TqYuH2zW/WEB-042-0726%20Square%20Ad%20Retirement%20Planning%20720x620.jpg"),
  business: ext("/assets/files/oZBOGL6c/WEB-042-0726%20Square%20Ad%20Business%20Lending%20720x620%20(1).jpg"),
  insuranceAd: ext("/assets/files/uJ8shnin/WEB-042-0926%20Square%20Ad%20INS%20720x620.jpg"),
  logoIcon: ext("/assets/img/logo-icon.svg"),
  logoWhite: ext("/assets/img/bravera-logo.svg"),
  logoDark: ext("/assets/img/bravera-fixed-logo.svg"),
  footerText: ext("/assets/img/bravera-text-footer.svg"),
  badlands: ext("/assets/files/kakfMktQ/WEB-039-0721%20Footer%20Image%20-%20White%20Badlands%201440x440.jpg"),
  splatter: ext("/assets/img/bravera-splatter-background.png"),
};

export const SOCIAL_ICONS = [
  { label: "Facebook", href: "https://www.facebook.com/BraveraBank/", src: ext("/assets/content/yubqMUlo/Social%20Icons%20NGN-06.png") },
  { label: "Instagram", href: "https://www.instagram.com/braverabank", src: ext("/assets/content/MZkmESJB/Social%20Icons%20NGN-07.png") },
  { label: "X", href: "https://x.com/braverabank", src: ext("/assets/content/kXbxsRB4/Social%20Icons%20NGN-08.png") },
  { label: "LinkedIn", href: "https://www.linkedin.com/company/braverabank/", src: ext("/assets/content/bYH5mIJC/Social%20Icons%20NGN-09.png") },
  { label: "YouTube", href: "https://www.youtube.com/braverabank", src: ext("/assets/content/7SoW8sgw/Social%20Icons%20NGN-10.png") },
  { label: "TikTok", href: "https://www.tiktok.com/@braverabank", src: ext("/assets/content/WSld5VR2/Social%20Icons%20NGN-11.png") },
];
