// Generated from client/templates/results/table/table.js.coffee (protocolname, appname, ccname helpers)
// and client/compatibility/countryCodesMap.js. Values not listed are shown as-is.

/** IP protocol number -> "NAME (n)" (the protocolname helper). */
export const PROTOCOL_NAMES: Readonly<Record<string, string>> = {
  "1": "ICMP (1)",
  "2": "IGMP (2)",
  "3": "GGP (3)",
  "4": "IPv4 (4)",
  "5": "ST (5)",
  "6": "TCP (6)",
  "7": "CBT (7)",
  "8": "EGP (8)",
  "9": "IGP (9)",
  "10": "BBN-RCC-MON (10)",
  "11": "NVP-II (11)",
  "12": "PUP (12)",
  "13": "ARGUS (13)",
  "14": "EMCON (14)",
  "15": "XNET (15)",
  "16": "CHAOS (16)",
  "17": "UDP (17)",
  "18": "MUX (18)",
  "19": "DCN-MEAS (19)",
  "20": "HMP (20)",
  "21": "PRM (21)",
  "22": "XNS-IDP (22)",
  "23": "TRUNK-1 (23)",
  "24": "TRUNK-2 (24)",
  "25": "LEAF-1 (25)",
  "26": "LEAF-2 (26)",
  "27": "RDP (27)",
  "28": "IRTP (28)",
  "29": "ISO-TP4 (29)",
  "30": "NETBLT (30)",
  "31": "MFE-NSP (31)",
  "32": "MERIT-INP (32)",
  "33": "DCCP (33)",
  "34": "3PC (34)",
  "35": "IDPR (35)",
  "36": "XTP (36)",
  "37": "DDP (37)",
  "38": "IDPR-CMTP (38)",
  "39": "TP++ (39)",
  "40": "IL (40)",
  "41": "IPv6 (41)",
  "42": "SDRP (42)",
  "43": "IPv6-Route (43)",
  "44": "IPv6-Frag (44)",
  "45": "IDRP (45)",
  "46": "RSVP (46)",
  "47": "GRE (47)",
  "48": "DSR (48)",
  "49": "BNA (49)",
  "50": "ESP (50)",
  "51": "AH (51)",
  "52": "I-NLSP (52)",
  "53": "SWIPE (53)",
  "54": "NARP (54)",
  "55": "MOBILE (55)",
  "56": "TLSP (56)",
  "57": "SKIP (57)",
  "58": "IPv6-ICMP (58)",
  "59": "IPv6-NoNxt (59)",
  "60": "IPv6-Opts (60)",
  "62": "CFTP (62)",
  "63": " (63)",
  "64": "SAT-EXPAK (64)",
  "65": "KRYPTOLAN (65)",
  "66": "RVD (66)",
  "67": "IPPC (67)",
  "69": "SAT-MON (69)",
  "70": "VISA (70)",
  "71": "IPCV (71)",
  "72": "CPNX (72)",
  "73": "CPHB (73)",
  "74": "WSN (74)",
  "75": "PVP (75)",
  "76": "BR-SAT-MON (76)",
  "77": "SUN-ND (77)",
  "78": "WB-MON (78)",
  "79": "WB-EXPAK (79)",
  "80": "ISO-IP (80)",
  "81": "VMTP (81)",
  "82": "SECURE-VMTP (82)",
  "83": "VINES (83)",
  "84": "TTP (84)",
  "85": "NSFNET-IGP (85)",
  "86": "DGP (86)",
  "87": "TCF (87)",
  "88": "EIGRP (88)",
  "89": "OSPFIGP (89)",
  "90": "Sprite-RPC (90)",
  "91": "LARP (91)",
  "92": "MTP (92)",
  "93": "AX.25 (93)",
  "94": "IPIP (94)",
  "95": "MICP (95)",
  "96": "SCC-SP (96)",
  "97": "ETHERIP (97)",
  "98": "ENCAP (98)",
  "100": "GMTP (100)",
  "101": "IFMP (101)",
  "102": "PNNI (102)",
  "103": "PIM (103)",
  "104": "ARIS (104)",
  "105": "SCPS (105)",
  "106": "QNX (106)",
  "107": "A/N (107)",
  "108": "IPComp (108)",
  "109": "SNP (109)",
  "110": "Compaq-Peer (110)",
  "111": "IPX-in-IP (111)",
  "112": "VRRP (112)",
  "113": "PGM (113)",
  "115": "L2TP (115)",
  "116": "DDX (116)",
  "117": "IATP (117)",
  "118": "STP (118)",
  "119": "SRP (119)",
  "120": "UTI (120)",
  "121": "SMP (121)",
  "122": "SM (122)",
  "123": "PTP (123)",
  "124": "ISIS over IPv4 (124)",
  "125": "FIRE (125)",
  "126": "CRTP (126)",
  "127": "CRUDP (127)",
  "128": "SSCOPMCE (128)",
  "129": "IPLT (129)",
  "130": "SPS (130)",
  "131": "PIPE (131)",
  "132": "SCTP (132)",
  "133": "FC (133)",
  "134": "RSVP-E2E-IGNORE (134)",
  "135": "Mobility Header (135)",
  "136": "UDPLite (136)",
  "137": "MPLS-in-IP (137)",
  "138": "manet (138)",
  "139": "HIP (139)",
  "140": "Shim6 (140)",
  "141": "WESP (141)",
  "142": "ROHC (142)",
  "255": "Reserved (255)"
};

/** Application (port) number -> "NAME (n)" (the appname helper). */
export const APPLICATION_NAMES: Readonly<Record<string, string>> = {
  "21": "FTP (21)",
  "22": "SSH (22)",
  "25": "SMTP (25)",
  "53": "DNS (53)",
  "67": "DHCP (67)",
  "69": "TFTP (69)",
  "80": "HTTP (80)",
  "110": "POP3 (110)",
  "119": "NNTP (119)",
  "137": "NETBIOS* (137)",
  "139": "SMB (139)",
  "143": "IMAP (143)",
  "161": "SNMP (161)",
  "179": "BGP (179)",
  "194": "IRC (194)",
  "389": "LDAP (389)",
  "427": "SLP (427)",
  "443": "SSL/TLS (443)",
  "502": "Modbus (502)",
  "554": "RTSP (554)",
  "646": "LDP (646)",
  "873": "RSYNC (873)",
  "902": "VMWare Server Console (902)",
  "1080": "SOCKS (1080)",
  "1723": "PPTP (1723)",
  "1863": "MSNP (1863)",
  "2223": "MSOffice Update (2223)",
  "2427": "MGCP (2427)",
  "2944": "MEGACO (2944)",
  "3306": "MySQL (3306)",
  "3544": "Teredo (3544)",
  "5004": "RTP (5004)",
  "5005": "RTCP** (5005)",
  "5050": "Yahoo Messenger (5050)",
  "5060": "SIP (5060)",
  "5190": "AIM (5190)",
  "5222": "Jabber (5222)",
  "5900": "VNC (5900)",
  "6346": "Gnutella (6346)",
  "6881": "BitTorrent (6881)",
  "20000": "DNP3 (20000)",
  "44818": "Ethernet/IP (44818)",
  "65533": "Palevo (65533)",
  "65534": "Poison Ivy (65534)"
};

/** Country code -> country name (the ccname helper). */
export const COUNTRY_NAMES: Readonly<Record<string, string>> = {
  "a1": "Anonymous Proxy",
  "a2": "Satellite Provider",
  "o1": "Other Country",
  "ad": "Andorra",
  "ae": "United Arab Emirates",
  "af": "Afghanistan",
  "ag": "Antigua and Barbuda",
  "ai": "Anguilla",
  "al": "Albania",
  "am": "Armenia",
  "ao": "Angola",
  "ap": "Asia/Pacific Region",
  "aq": "Antarctica",
  "ar": "Argentina",
  "as": "American Samoa",
  "at": "Austria",
  "au": "Australia",
  "aw": "Aruba",
  "ax": "Aland Islands",
  "az": "Azerbaijan",
  "ba": "Bosnia and Herzegovina",
  "bb": "Barbados",
  "bd": "Bangladesh",
  "be": "Belgium",
  "bf": "Burkina Faso",
  "bg": "Bulgaria",
  "bh": "Bahrain",
  "bi": "Burundi",
  "bj": "Benin",
  "bl": "Saint Bartelemey",
  "bm": "Bermuda",
  "bn": "Brunei Darussalam",
  "bo": "Bolivia",
  "bq": "Bonaire, Saint Eustatius and Saba",
  "br": "Brazil",
  "bs": "Bahamas",
  "bt": "Bhutan",
  "bv": "Bouvet Island",
  "bw": "Botswana",
  "by": "Belarus",
  "bz": "Belize",
  "ca": "Canada",
  "cc": "Cocos (Keeling) Islands",
  "cd": "Congo, The Democratic Republic of the",
  "cf": "Central African Republic",
  "cg": "Congo",
  "ch": "Switzerland",
  "ci": "Cote d'Ivoire",
  "ck": "Cook Islands",
  "cl": "Chile",
  "cm": "Cameroon",
  "cn": "China",
  "co": "Colombia",
  "cr": "Costa Rica",
  "cu": "Cuba",
  "cv": "Cape Verde",
  "cw": "Curacao",
  "cx": "Christmas Island",
  "cy": "Cyprus",
  "cz": "Czech Republic",
  "de": "Germany",
  "dj": "Djibouti",
  "dk": "Denmark",
  "dm": "Dominica",
  "do": "Dominican Republic",
  "dz": "Algeria",
  "ec": "Ecuador",
  "ee": "Estonia",
  "eg": "Egypt",
  "eh": "Western Sahara",
  "er": "Eritrea",
  "es": "Spain",
  "et": "Ethiopia",
  "eu": "Europe",
  "fi": "Finland",
  "fj": "Fiji",
  "fk": "Falkland Islands (Malvinas)",
  "fm": "Micronesia, Federated States of",
  "fo": "Faroe Islands",
  "fr": "France",
  "ga": "Gabon",
  "gb": "United Kingdom",
  "gd": "Grenada",
  "ge": "Georgia",
  "gf": "French Guiana",
  "gg": "Guernsey",
  "gh": "Ghana",
  "gi": "Gibraltar",
  "gl": "Greenland",
  "gm": "Gambia",
  "gn": "Guinea",
  "gp": "Guadeloupe",
  "gq": "Equatorial Guinea",
  "gr": "Greece",
  "gs": "South Georgia and the South Sandwich Islands",
  "gt": "Guatemala",
  "gu": "Guam",
  "gw": "Guinea-Bissau",
  "gy": "Guyana",
  "hk": "Hong Kong",
  "hm": "Heard Island and McDonald Islands",
  "hn": "Honduras",
  "hr": "Croatia",
  "ht": "Haiti",
  "hu": "Hungary",
  "id": "Indonesia",
  "ie": "Ireland",
  "il": "Israel",
  "im": "Isle of Man",
  "in": "India",
  "io": "British Indian Ocean Territory",
  "iq": "Iraq",
  "ir": "Iran, Islamic Republic of",
  "is": "Iceland",
  "it": "Italy",
  "je": "Jersey",
  "jm": "Jamaica",
  "jo": "Jordan",
  "jp": "Japan",
  "ke": "Kenya",
  "kg": "Kyrgyzstan",
  "kh": "Cambodia",
  "ki": "Kiribati",
  "km": "Comoros",
  "kn": "Saint Kitts and Nevis",
  "kp": "Korea, Democratic People's Republic of",
  "kr": "Korea, Republic of",
  "kw": "Kuwait",
  "ky": "Cayman Islands",
  "kz": "Kazakhstan",
  "la": "Lao People's Democratic Republic",
  "lb": "Lebanon",
  "lc": "Saint Lucia",
  "li": "Liechtenstein",
  "lk": "Sri Lanka",
  "lr": "Liberia",
  "ls": "Lesotho",
  "lt": "Lithuania",
  "lu": "Luxembourg",
  "lv": "Latvia",
  "ly": "Libyan Arab Jamahiriya",
  "ma": "Morocco",
  "mc": "Monaco",
  "md": "Moldova, Republic of",
  "me": "Montenegro",
  "mf": "Saint Martin",
  "mg": "Madagascar",
  "mh": "Marshall Islands",
  "mk": "Macedonia",
  "ml": "Mali",
  "mm": "Myanmar",
  "mn": "Mongolia",
  "mo": "Macao",
  "mp": "Northern Mariana Islands",
  "mq": "Martinique",
  "mr": "Mauritania",
  "ms": "Montserrat",
  "mt": "Malta",
  "mu": "Mauritius",
  "mv": "Maldives",
  "mw": "Malawi",
  "mx": "Mexico",
  "my": "Malaysia",
  "mz": "Mozambique",
  "na": "Namibia",
  "nc": "New Caledonia",
  "ne": "Niger",
  "nf": "Norfolk Island",
  "ng": "Nigeria",
  "ni": "Nicaragua",
  "nl": "Netherlands",
  "no": "Norway",
  "np": "Nepal",
  "nr": "Nauru",
  "nu": "Niue",
  "nz": "New Zealand",
  "om": "Oman",
  "pa": "Panama",
  "pe": "Peru",
  "pf": "French Polynesia",
  "pg": "Papua New Guinea",
  "ph": "Philippines",
  "pk": "Pakistan",
  "pl": "Poland",
  "pm": "Saint Pierre and Miquelon",
  "pn": "Pitcairn",
  "pr": "Puerto Rico",
  "ps": "Palestinian Territory",
  "pt": "Portugal",
  "pw": "Palau",
  "py": "Paraguay",
  "qa": "Qatar",
  "re": "Reunion",
  "ro": "Romania",
  "rs": "Serbia",
  "ru": "Russian Federation",
  "rw": "Rwanda",
  "sa": "Saudi Arabia",
  "sb": "Solomon Islands",
  "sc": "Seychelles",
  "sd": "Sudan",
  "se": "Sweden",
  "sg": "Singapore",
  "sh": "Saint Helena",
  "si": "Slovenia",
  "sj": "Svalbard and Jan Mayen",
  "sk": "Slovakia",
  "sl": "Sierra Leone",
  "sm": "San Marino",
  "sn": "Senegal",
  "so": "Somalia",
  "sr": "Suriname",
  "ss": "South Sudan",
  "st": "Sao Tome and Principe",
  "sv": "El Salvador",
  "sx": "Sint Maarten",
  "sy": "Syrian Arab Republic",
  "sz": "Swaziland",
  "tc": "Turks and Caicos Islands",
  "td": "Chad",
  "tf": "French Southern Territories",
  "tg": "Togo",
  "th": "Thailand",
  "tj": "Tajikistan",
  "tk": "Tokelau",
  "tl": "Timor-Leste",
  "tm": "Turkmenistan",
  "tn": "Tunisia",
  "to": "Tonga",
  "tr": "Turkey",
  "tt": "Trinidad and Tobago",
  "tv": "Tuvalu",
  "tw": "Taiwan",
  "tz": "Tanzania, United Republic of",
  "ua": "Ukraine",
  "ug": "Uganda",
  "um": "United States Minor Outlying Islands",
  "us": "United States",
  "uy": "Uruguay",
  "uz": "Uzbekistan",
  "va": "Holy See (Vatican City State)",
  "vc": "Saint Vincent and the Grenadines",
  "ve": "Venezuela",
  "vg": "Virgin Islands, British",
  "vi": "Virgin Islands, U.S.",
  "vn": "Vietnam",
  "vu": "Vanuatu",
  "wf": "Wallis and Futuna",
  "ws": "Samoa",
  "ye": "Yemen",
  "yt": "Mayotte",
  "za": "South Africa",
  "zm": "Zambia",
  "zw": "Zimbabwe"
};

/** Options of the builder country pickers (window.countryCodesMap). */
export const COUNTRY_OPTIONS: readonly { value: string; name: string }[] = [
  {
    "value": "--",
    "name": "N/A (private and reserved)"
  },
  {
    "value": "o1",
    "name": "Other"
  },
  {
    "value": "a1",
    "name": "Anonymous proxy"
  },
  {
    "value": "a2",
    "name": "Satellite provider"
  },
  {
    "value": "au",
    "name": "Australia (AU)"
  },
  {
    "value": "cn",
    "name": "China (CN)"
  },
  {
    "value": "jp",
    "name": "Japan (JP)"
  },
  {
    "value": "th",
    "name": "Thailand (TH)"
  },
  {
    "value": "in",
    "name": "India (IN)"
  },
  {
    "value": "my",
    "name": "Malaysia (MY)"
  },
  {
    "value": "kr",
    "name": "Korea, Republic of (KR)"
  },
  {
    "value": "hk",
    "name": "Hong Kong (HK)"
  },
  {
    "value": "tw",
    "name": "Taiwan (TW)"
  },
  {
    "value": "ph",
    "name": "Philippines (PH)"
  },
  {
    "value": "vn",
    "name": "Vietnam (VN)"
  },
  {
    "value": "ru",
    "name": "Russian Federation (RU)"
  },
  {
    "value": "fr",
    "name": "France (FR)"
  },
  {
    "value": "eu",
    "name": "Europe (EU)"
  },
  {
    "value": "de",
    "name": "Germany (DE)"
  },
  {
    "value": "il",
    "name": "Israel (IL)"
  },
  {
    "value": "se",
    "name": "Sweden (SE)"
  },
  {
    "value": "it",
    "name": "Italy (IT)"
  },
  {
    "value": "gr",
    "name": "Greece (GR)"
  },
  {
    "value": "nl",
    "name": "Netherlands (NL)"
  },
  {
    "value": "es",
    "name": "Spain (ES)"
  },
  {
    "value": "at",
    "name": "Austria (AT)"
  },
  {
    "value": "gb",
    "name": "United Kingdom (GB)"
  },
  {
    "value": "be",
    "name": "Belgium (BE)"
  },
  {
    "value": "ae",
    "name": "United Arab Emirates (AE)"
  },
  {
    "value": "dk",
    "name": "Denmark (DK)"
  },
  {
    "value": "kz",
    "name": "Kazakhstan (KZ)"
  },
  {
    "value": "pt",
    "name": "Portugal (PT)"
  },
  {
    "value": "sa",
    "name": "Saudi Arabia (SA)"
  },
  {
    "value": "ir",
    "name": "Iran, Islamic Republic of (IR)"
  },
  {
    "value": "no",
    "name": "Norway (NO)"
  },
  {
    "value": "us",
    "name": "United States (US)"
  },
  {
    "value": "mx",
    "name": "Mexico (MX)"
  },
  {
    "value": "ca",
    "name": "Canada (CA)"
  },
  {
    "value": "sy",
    "name": "Syrian Arab Republic (SY)"
  },
  {
    "value": "ua",
    "name": "Ukraine (UA)"
  },
  {
    "value": "cy",
    "name": "Cyprus (CY)"
  },
  {
    "value": "cz",
    "name": "Czech Republic (CZ)"
  },
  {
    "value": "ch",
    "name": "Switzerland (CH)"
  },
  {
    "value": "iq",
    "name": "Iraq (IQ)"
  },
  {
    "value": "tr",
    "name": "Turkey (TR)"
  },
  {
    "value": "ro",
    "name": "Romania (RO)"
  },
  {
    "value": "lb",
    "name": "Lebanon (LB)"
  },
  {
    "value": "hu",
    "name": "Hungary (HU)"
  },
  {
    "value": "ge",
    "name": "Georgia (GE)"
  },
  {
    "value": "af",
    "name": "Afghanistan (AF)"
  },
  {
    "value": "br",
    "name": "Brazil (BR)"
  },
  {
    "value": "az",
    "name": "Azerbaijan (AZ)"
  },
  {
    "value": "ps",
    "name": "Palestinian Territory (PS)"
  },
  {
    "value": "lt",
    "name": "Lithuania (LT)"
  },
  {
    "value": "om",
    "name": "Oman (OM)"
  },
  {
    "value": "sk",
    "name": "Slovakia (SK)"
  },
  {
    "value": "rs",
    "name": "Serbia (RS)"
  },
  {
    "value": "fi",
    "name": "Finland (FI)"
  },
  {
    "value": "is",
    "name": "Iceland (IS)"
  },
  {
    "value": "bg",
    "name": "Bulgaria (BG)"
  },
  {
    "value": "si",
    "name": "Slovenia (SI)"
  },
  {
    "value": "md",
    "name": "Moldova, Republic of (MD)"
  },
  {
    "value": "mk",
    "name": "Macedonia (MK)"
  },
  {
    "value": "li",
    "name": "Liechtenstein (LI)"
  },
  {
    "value": "je",
    "name": "Jersey (JE)"
  },
  {
    "value": "pl",
    "name": "Poland (PL)"
  },
  {
    "value": "hr",
    "name": "Croatia (HR)"
  },
  {
    "value": "ba",
    "name": "Bosnia and Herzegovina (BA)"
  },
  {
    "value": "ee",
    "name": "Estonia (EE)"
  },
  {
    "value": "lv",
    "name": "Latvia (LV)"
  },
  {
    "value": "jo",
    "name": "Jordan (JO)"
  },
  {
    "value": "kg",
    "name": "Kyrgyzstan (KG)"
  },
  {
    "value": "re",
    "name": "Reunion (RE)"
  },
  {
    "value": "yt",
    "name": "Mayotte (YT)"
  },
  {
    "value": "ie",
    "name": "Ireland (IE)"
  },
  {
    "value": "im",
    "name": "Isle of Man (IM)"
  },
  {
    "value": "ly",
    "name": "Libya (LY)"
  },
  {
    "value": "lu",
    "name": "Luxembourg (LU)"
  },
  {
    "value": "am",
    "name": "Armenia (AM)"
  },
  {
    "value": "vg",
    "name": "Virgin Islands, British (VG)"
  },
  {
    "value": "ye",
    "name": "Yemen (YE)"
  },
  {
    "value": "by",
    "name": "Belarus (BY)"
  },
  {
    "value": "gi",
    "name": "Gibraltar (GI)"
  },
  {
    "value": "ke",
    "name": "Kenya (KE)"
  },
  {
    "value": "cl",
    "name": "Chile (CL)"
  },
  {
    "value": "qa",
    "name": "Qatar (QA)"
  },
  {
    "value": "kw",
    "name": "Kuwait (KW)"
  },
  {
    "value": "gp",
    "name": "Guadeloupe (GP)"
  },
  {
    "value": "mq",
    "name": "Martinique (MQ)"
  },
  {
    "value": "gf",
    "name": "French Guiana (GF)"
  },
  {
    "value": "eg",
    "name": "Egypt (EG)"
  },
  {
    "value": "do",
    "name": "Dominican Republic (DO)"
  },
  {
    "value": "gu",
    "name": "Guam (GU)"
  },
  {
    "value": "pr",
    "name": "Puerto Rico (PR)"
  },
  {
    "value": "vi",
    "name": "Virgin Islands, U.S. (VI)"
  },
  {
    "value": "nz",
    "name": "New Zealand (NZ)"
  },
  {
    "value": "sg",
    "name": "Singapore (SG)"
  },
  {
    "value": "id",
    "name": "Indonesia (ID)"
  },
  {
    "value": "np",
    "name": "Nepal (NP)"
  },
  {
    "value": "pg",
    "name": "Papua New Guinea (PG)"
  },
  {
    "value": "pk",
    "name": "Pakistan (PK)"
  },
  {
    "value": "ap",
    "name": "Asia/Pacific Region (AP)"
  },
  {
    "value": "pa",
    "name": "Panama (PA)"
  },
  {
    "value": "cr",
    "name": "Costa Rica (CR)"
  },
  {
    "value": "bb",
    "name": "Barbados (BB)"
  },
  {
    "value": "bs",
    "name": "Bahamas (BS)"
  },
  {
    "value": "lc",
    "name": "Saint Lucia (LC)"
  },
  {
    "value": "ar",
    "name": "Argentina (AR)"
  },
  {
    "value": "bd",
    "name": "Bangladesh (BD)"
  },
  {
    "value": "tk",
    "name": "Tokelau (TK)"
  },
  {
    "value": "kh",
    "name": "Cambodia (KH)"
  },
  {
    "value": "mo",
    "name": "Macau (MO)"
  },
  {
    "value": "mv",
    "name": "Maldives (MV)"
  },
  {
    "value": "nc",
    "name": "New Caledonia (NC)"
  },
  {
    "value": "fj",
    "name": "Fiji (FJ)"
  },
  {
    "value": "mn",
    "name": "Mongolia (MN)"
  },
  {
    "value": "wf",
    "name": "Wallis and Futuna (WF)"
  },
  {
    "value": "al",
    "name": "Albania (AL)"
  },
  {
    "value": "uz",
    "name": "Uzbekistan (UZ)"
  },
  {
    "value": "me",
    "name": "Montenegro (ME)"
  },
  {
    "value": "bz",
    "name": "Belize (BZ)"
  },
  {
    "value": "kp",
    "name": "Korea, Democratic People's Republic of (KP)"
  },
  {
    "value": "va",
    "name": "Holy See (Vatican City State) (VA)"
  },
  {
    "value": "aq",
    "name": "Antarctica (AQ)"
  },
  {
    "value": "pe",
    "name": "Peru (PE)"
  },
  {
    "value": "bm",
    "name": "Bermuda (BM)"
  },
  {
    "value": "cw",
    "name": "Curacao (CW)"
  },
  {
    "value": "co",
    "name": "Colombia (CO)"
  },
  {
    "value": "ve",
    "name": "Venezuela (VE)"
  },
  {
    "value": "ec",
    "name": "Ecuador (EC)"
  },
  {
    "value": "za",
    "name": "South Africa (ZA)"
  },
  {
    "value": "kn",
    "name": "Saint Kitts and Nevis (KN)"
  },
  {
    "value": "ws",
    "name": "Samoa (WS)"
  },
  {
    "value": "bo",
    "name": "Bolivia (BO)"
  },
  {
    "value": "gg",
    "name": "Guernsey (GG)"
  },
  {
    "value": "mt",
    "name": "Malta (MT)"
  },
  {
    "value": "tj",
    "name": "Tajikistan (TJ)"
  },
  {
    "value": "sc",
    "name": "Seychelles (SC)"
  },
  {
    "value": "bh",
    "name": "Bahrain (BH)"
  },
  {
    "value": "ng",
    "name": "Nigeria (NG)"
  },
  {
    "value": "zw",
    "name": "Zimbabwe (ZW)"
  },
  {
    "value": "lr",
    "name": "Liberia (LR)"
  },
  {
    "value": "gh",
    "name": "Ghana (GH)"
  },
  {
    "value": "tz",
    "name": "Tanzania, United Republic of (TZ)"
  },
  {
    "value": "zm",
    "name": "Zambia (ZM)"
  },
  {
    "value": "mg",
    "name": "Madagascar (MG)"
  },
  {
    "value": "ao",
    "name": "Angola (AO)"
  },
  {
    "value": "na",
    "name": "Namibia (NA)"
  },
  {
    "value": "ci",
    "name": "Cote D'Ivoire (CI)"
  },
  {
    "value": "sd",
    "name": "Sudan (SD)"
  },
  {
    "value": "ug",
    "name": "Uganda (UG)"
  },
  {
    "value": "cm",
    "name": "Cameroon (CM)"
  },
  {
    "value": "mw",
    "name": "Malawi (MW)"
  },
  {
    "value": "ga",
    "name": "Gabon (GA)"
  },
  {
    "value": "ml",
    "name": "Mali (ML)"
  },
  {
    "value": "bj",
    "name": "Benin (BJ)"
  },
  {
    "value": "td",
    "name": "Chad (TD)"
  },
  {
    "value": "bw",
    "name": "Botswana (BW)"
  },
  {
    "value": "cv",
    "name": "Cape Verde (CV)"
  },
  {
    "value": "rw",
    "name": "Rwanda (RW)"
  },
  {
    "value": "cg",
    "name": "Congo (CG)"
  },
  {
    "value": "mz",
    "name": "Mozambique (MZ)"
  },
  {
    "value": "gm",
    "name": "Gambia (GM)"
  },
  {
    "value": "ls",
    "name": "Lesotho (LS)"
  },
  {
    "value": "mu",
    "name": "Mauritius (MU)"
  },
  {
    "value": "ma",
    "name": "Morocco (MA)"
  },
  {
    "value": "dz",
    "name": "Algeria (DZ)"
  },
  {
    "value": "gn",
    "name": "Guinea (GN)"
  },
  {
    "value": "cd",
    "name": "Congo, The Democratic Republic of the (CD)"
  },
  {
    "value": "sz",
    "name": "Swaziland (SZ)"
  },
  {
    "value": "bf",
    "name": "Burkina Faso (BF)"
  },
  {
    "value": "sl",
    "name": "Sierra Leone (SL)"
  },
  {
    "value": "so",
    "name": "Somalia (SO)"
  },
  {
    "value": "ne",
    "name": "Niger (NE)"
  },
  {
    "value": "cf",
    "name": "Central African Republic (CF)"
  },
  {
    "value": "tg",
    "name": "Togo (TG)"
  },
  {
    "value": "bi",
    "name": "Burundi (BI)"
  },
  {
    "value": "gq",
    "name": "Equatorial Guinea (GQ)"
  },
  {
    "value": "ss",
    "name": "South Sudan (SS)"
  },
  {
    "value": "sn",
    "name": "Senegal (SN)"
  },
  {
    "value": "mr",
    "name": "Mauritania (MR)"
  },
  {
    "value": "dj",
    "name": "Djibouti (DJ)"
  },
  {
    "value": "km",
    "name": "Comoros (KM)"
  },
  {
    "value": "tn",
    "name": "Tunisia (TN)"
  },
  {
    "value": "bt",
    "name": "Bhutan (BT)"
  },
  {
    "value": "uy",
    "name": "Uruguay (UY)"
  },
  {
    "value": "gl",
    "name": "Greenland (GL)"
  },
  {
    "value": "ky",
    "name": "Cayman Islands (KY)"
  },
  {
    "value": "jm",
    "name": "Jamaica (JM)"
  },
  {
    "value": "gt",
    "name": "Guatemala (GT)"
  },
  {
    "value": "mh",
    "name": "Marshall Islands (MH)"
  },
  {
    "value": "aw",
    "name": "Aruba (AW)"
  },
  {
    "value": "mc",
    "name": "Monaco (MC)"
  },
  {
    "value": "ai",
    "name": "Anguilla (AI)"
  },
  {
    "value": "gd",
    "name": "Grenada (GD)"
  },
  {
    "value": "py",
    "name": "Paraguay (PY)"
  },
  {
    "value": "ms",
    "name": "Montserrat (MS)"
  },
  {
    "value": "tc",
    "name": "Turks and Caicos Islands (TC)"
  },
  {
    "value": "ag",
    "name": "Antigua and Barbuda (AG)"
  },
  {
    "value": "tv",
    "name": "Tuvalu (TV)"
  },
  {
    "value": "sb",
    "name": "Solomon Islands (SB)"
  },
  {
    "value": "vu",
    "name": "Vanuatu (VU)"
  },
  {
    "value": "sr",
    "name": "Suriname (SR)"
  },
  {
    "value": "ck",
    "name": "Cook Islands (CK)"
  },
  {
    "value": "nu",
    "name": "Niue (NU)"
  },
  {
    "value": "tf",
    "name": "French Southern Territories (TF)"
  },
  {
    "value": "nf",
    "name": "Norfolk Island (NF)"
  },
  {
    "value": "bn",
    "name": "Brunei Darussalam (BN)"
  },
  {
    "value": "tm",
    "name": "Turkmenistan (TM)"
  },
  {
    "value": "pn",
    "name": "Pitcairn Islands (PN)"
  },
  {
    "value": "sm",
    "name": "San Marino (SM)"
  },
  {
    "value": "ax",
    "name": "Aland Islands (AX)"
  },
  {
    "value": "fo",
    "name": "Faroe Islands (FO)"
  },
  {
    "value": "sj",
    "name": "Svalbard and Jan Mayen (SJ)"
  },
  {
    "value": "cc",
    "name": "Cocos (Keeling) Islands (CC)"
  },
  {
    "value": "nr",
    "name": "Nauru (NR)"
  },
  {
    "value": "gs",
    "name": "South Georgia and the South Sandwich Islands (GS)"
  },
  {
    "value": "um",
    "name": "United States Minor Outlying Islands (UM)"
  },
  {
    "value": "sx",
    "name": "Sint Maarten (Dutch part) (SX)"
  },
  {
    "value": "gw",
    "name": "Guinea-Bissau (GW)"
  },
  {
    "value": "mf",
    "name": "Saint Martin (MF)"
  },
  {
    "value": "vc",
    "name": "Saint Vincent and the Grenadines (VC)"
  },
  {
    "value": "pm",
    "name": "Saint Pierre and Miquelon (PM)"
  },
  {
    "value": "bl",
    "name": "Saint Barthelemy (BL)"
  },
  {
    "value": "dm",
    "name": "Dominica (DM)"
  },
  {
    "value": "st",
    "name": "Sao Tome and Principe (ST)"
  },
  {
    "value": "fk",
    "name": "Falkland Islands (Malvinas) (FK)"
  },
  {
    "value": "mp",
    "name": "Northern Mariana Islands (MP)"
  },
  {
    "value": "tl",
    "name": "Timor-Leste (TL)"
  },
  {
    "value": "bq",
    "name": "Bonaire, Saint Eustatius and Saba (BQ)"
  },
  {
    "value": "ki",
    "name": "Kiribati (KI)"
  },
  {
    "value": "fm",
    "name": "Micronesia, Federated States of (FM)"
  },
  {
    "value": "pw",
    "name": "Palau (PW)"
  },
  {
    "value": "to",
    "name": "Tonga (TO)"
  },
  {
    "value": "gy",
    "name": "Guyana (GY)"
  },
  {
    "value": "hn",
    "name": "Honduras (HN)"
  },
  {
    "value": "ni",
    "name": "Nicaragua (NI)"
  },
  {
    "value": "sv",
    "name": "El Salvador (SV)"
  },
  {
    "value": "ad",
    "name": "Andorra (AD)"
  },
  {
    "value": "mm",
    "name": "Myanmar (MM)"
  },
  {
    "value": "lk",
    "name": "Sri Lanka (LK)"
  },
  {
    "value": "ht",
    "name": "Haiti (HT)"
  },
  {
    "value": "tt",
    "name": "Trinidad and Tobago (TT)"
  },
  {
    "value": "as",
    "name": "American Samoa (AS)"
  },
  {
    "value": "la",
    "name": "Lao People's Democratic Republic (LA)"
  },
  {
    "value": "pf",
    "name": "French Polynesia (PF)"
  },
  {
    "value": "cu",
    "name": "Cuba (CU)"
  },
  {
    "value": "sh",
    "name": "Saint Helena (SH)"
  },
  {
    "value": "er",
    "name": "Eritrea (ER)"
  },
  {
    "value": "et",
    "name": "Ethiopia (ET)"
  },
  {
    "value": "io",
    "name": "British Indian Ocean Territory (IO)"
  }
];
