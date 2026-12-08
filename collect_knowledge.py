#!/usr/bin/env python3
"""Collect reference knowledge: concepts from Wikipedia, compounds from PubChem.

The measurement library answers "how much". It could not answer "what is
graphene", because a corpus of research abstracts assumes its fundamentals.
This fills that gap from two open sources that can be checked by the reader:

  * Wikipedia  - encyclopedic definitions, CC BY-SA 4.0, every entry stored
                 with its canonical URL so the claim can be followed.
  * PubChem    - chemical identity and properties, public domain, from the
                 US National Library of Medicine.

Neither needs a key. Both are rate limited from a shared address, so requests
are paced and retried. A topic that fails is skipped and counted; one failure
never stops the run. Re-running updates in place rather than duplicating.
"""

from __future__ import annotations

import argparse
import json
import sys
import time
import urllib.parse
from collections import Counter
from datetime import datetime, timezone

import requests

import db

WIKI = "https://en.wikipedia.org/w/api.php"
BATCH = 20          # titles per request; the action API's limit for extracts
PUBCHEM = "https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/"
UA = ("GrapheneBatteryResearchAgent/1.0 (research tool; "
      "+https://github.com/jefy381996/Research_Agent)")
PACE = 1.1          # seconds between requests, to stay inside the shared limit
MAX_RETRY = 4

TOPICS = {
    "Graphene and carbon materials": [
        "Graphene", "Graphite", "Graphene oxide", "Carbon nanotube",
        "Fullerene", "Carbon", "Allotropes of carbon", "Hard carbon",
        "Activated carbon", "Carbon black", "Graphene nanoribbon",
        "Bilayer graphene", "Graphene quantum dot", "Graphane", "Graphyne",
        "Carbon fiber", "Diamond", "Carbon nanofoam",
        "Carbide-derived carbon", "Graphene foam",
        "Two-dimensional materials", "MXenes", "Hexagonal boron nitride",
        "Molybdenum disulfide", "Van der Waals heterostructure",
        "Nanomaterials", "Nanocomposite", "Aerogel", "MXene", "Borophene",
        "Silicene", "Germanene", "Phosphorene", "Stanene",
        "Transition metal dichalcogenide monolayers", "Tungsten disulfide",
        "Metal–organic framework", "Covalent organic framework", "Zeolite",
        "Carbyne", "Amorphous carbon", "Glassy carbon", "Pyrolytic carbon",
        "Expanded graphite", "Graphite intercalation compound",
        "Carbon nanobud", "Buckypaper", "Highly oriented pyrolytic graphite",
        "Nanodiamond", "Biochar", "Petroleum coke", "Carbon nanothread",
        "Graphene aerogel", "Reduced graphene oxide", "Epitaxial graphene",
        "Pencil", "Fullerene chemistry", "Carbon nanotube actuator",
    ],
    "Properties and physics": [
        "Thermal conductivity", "Electrical resistivity and conductivity",
        "Young's modulus", "Ultimate tensile strength",
        "Specific surface area", "BET theory", "Electron mobility",
        "Quantum Hall effect", "Ballistic conduction", "Band gap",
        "Work function", "Dirac equation", "Phonon", "Density of states",
        "Percolation threshold", "Specific heat capacity", "Diffusion",
        "Fick's laws of diffusion", "Arrhenius equation", "Activation energy",
        "Ohm's law", "Electric current", "Voltage",
        "Electrical resistance and conductance", "Sheet resistance",
        "Capacitance", "Permittivity", "Dielectric", "Magnetism",
        "Thermal conduction", "Heat transfer", "Convection",
        "Thermal radiation", "Emissivity", "Thermal diffusivity", "Entropy",
        "Gibbs free energy", "Enthalpy", "Chemical equilibrium",
        "Reaction rate", "Catalysis", "Surface tension", "Capillary action",
        "Osmotic pressure", "Debye length", "Mean free path", "Drude model",
    ],
    "Making and processing": [
        "Chemical vapor deposition", "Exfoliation joint", "Hummers' method",
        "Epitaxy", "Ball mill", "Spin coating", "Electrospinning",
        "Hydrothermal synthesis", "Sol–gel process", "Pyrolysis",
        "Annealing (materials science)", "Sputter deposition",
        "Atomic layer deposition", "Roll-to-roll processing", "Freeze-drying",
        "Calcination", "Doping (semiconductor)", "Spray pyrolysis",
        "Liquid-phase exfoliation", "Mechanical exfoliation",
        "Chemical reduction", "Thermal reduction",
        "Electrochemical exfoliation", "Microwave-assisted chemistry",
        "Plasma processing", "Laser ablation", "Arc discharge",
        "Flame synthesis", "Template synthesis", "Co-precipitation",
        "Solvothermal synthesis",
        "Self-propagating high-temperature synthesis", "Centrifugation",
        "Filtration", "Dialysis", "Washing", "Vacuum filtration",
        "Spray drying", "Dip coating", "Blade coating",
        "Langmuir–Blodgett film", "Transfer printing",
    ],
    "Battery fundamentals": [
        "Electric battery", "Lithium-ion battery", "Anode", "Cathode",
        "Electrode", "Electrolyte", "Separator (electricity)",
        "Current collector", "Electrochemical cell", "Galvanic cell",
        "Half-cell", "Electrochemistry", "Redox",
        "Faraday's laws of electrolysis", "Nernst equation",
        "Standard electrode potential", "State of charge",
        "Depth of discharge", "Open-circuit voltage", "Internal resistance",
        "Energy density", "Specific energy", "Power density",
        "Rechargeable battery", "Battery pack", "Battery management system",
        "Electric vehicle battery",
    ],
    "Battery chemistries": [
        "Lithium iron phosphate battery", "Lithium cobalt oxide",
        "Lithium nickel manganese cobalt oxides", "Lithium titanate",
        "Lithium–sulfur battery", "Sodium-ion battery",
        "Potassium-ion battery", "Zinc-ion battery", "Magnesium battery",
        "Aluminium-ion battery", "Lithium–air battery", "Solid-state battery",
        "Flow battery", "Supercapacitor", "Lead–acid battery",
        "Nickel–metal hydride battery", "Lithium polymer battery",
        "Sodium–sulfur battery", "Lithium vanadium phosphate battery",
    ],
    "Electrode materials": [
        "Silicon", "Tin", "Lithium", "Sulfur", "Selenium", "Titanium dioxide",
        "Iron(III) oxide", "Iron(II,III) oxide", "Cobalt(II,III) oxide",
        "Manganese dioxide", "Vanadium(V) oxide", "Niobium pentoxide",
        "Tin dioxide", "Antimony", "Bismuth", "Germanium", "Black phosphorus",
        "Nickel(II) oxide", "Copper(II) oxide", "Zinc oxide", "Prussian blue",
        "Lithium iron phosphate", "Silicon dioxide",
    ],
    "Electrolytes and interfaces": [
        "Solid electrolyte interphase", "Lithium hexafluorophosphate",
        "Ethylene carbonate", "Dimethyl carbonate", "Diethyl carbonate",
        "Propylene carbonate", "Ionic liquid", "Fast ion conductor",
        "Polymer electrolyte", "NASICON", "Dendrite (crystal)",
        "Double layer (surface science)", "Pseudocapacitance",
        "Intercalation (chemistry)", "Overpotential",
        "Butler–Volmer equation", "Passivation (chemistry)",
    ],
    "Degradation and safety": [
        "Thermal runaway", "Battery recycling", "Short circuit", "Corrosion",
        "Fatigue (material)", "Creep (deformation)", "Self-discharge",
        "Memory effect",
    ],
    "Electronics and devices": [
        "Field-effect transistor", "Semiconductor", "Transistor",
        "Integrated circuit", "Thin-film transistor", "Schottky barrier",
        "Ohmic contact", "Ballistic conduction", "Electron mobility",
        "Flexible electronics", "Printed electronics",
        "Transparent conducting film", "Indium tin oxide", "Touchscreen",
        "Radio-frequency engineering", "Interconnect", "Moore's law",
        "Electronics", "Electronic component", "Printed circuit board",
        "Electrical conductor", "Insulator (electricity)", "Resistor",
        "Inductor", "Antenna (radio)", "Electromagnetic interference",
        "Electromagnetic shielding", "Faraday cage", "Microwave",
        "Radio frequency", "5G", "Signal integrity", "Joule heating",
        "Thermal management (electronics)", "Heat sink",
        "Thermal interface material", "Soldering", "Via (electronics)",
        "Packaging (microfabrication)", "System on a chip",
        "Neuromorphic engineering", "Quantum computing",
    ],
    "Sensing and detection": [
        "Biosensor", "Chemical sensor", "Gas detector", "Photodetector",
        "Strain gauge", "Surface plasmon resonance", "Electrochemical sensor",
        "Wearable technology", "Limit of detection",
        "Selectivity (chemistry)", "Sensor", "Transducer", "Thermistor",
        "Accelerometer", "Pressure sensor", "Humidity sensor",
        "Piezoresistive effect", "Piezoelectricity", "Hall effect sensor",
        "Immunoassay", "Aptamer", "Enzyme", "Glucose meter",
        "Point-of-care testing", "Electronic nose",
        "Volatile organic compound", "Nitrogen dioxide", "Ammonia",
        "Hydrogen sulfide", "Carbon monoxide", "Methane", "Breath analysis",
        "Signal-to-noise ratio", "Calibration", "Sensitivity and specificity",
        "Hysteresis", "Air quality index", "Water quality", "Heavy metals",
        "Pesticide", "Internet of things", "Structural health monitoring",
        "Non-invasive monitoring",
    ],
    "Membranes and separation": [
        "Membrane technology", "Reverse osmosis", "Desalination",
        "Water purification", "Nanofiltration", "Gas separation",
        "Adsorption", "Carbon capture and storage", "Molecular sieve",
        "Osmosis", "Filtration", "Microfiltration", "Ultrafiltration",
        "Pervaporation", "Forward osmosis", "Capacitive deionization",
        "Ion exchange", "Chromatography", "Distillation",
        "Solvent extraction", "Wastewater treatment", "Drinking water",
        "Brine", "Fouling", "Selectivity", "Permeability (earth sciences)",
        "Knudsen diffusion", "Sieve",
    ],
    "Composites and coatings": [
        "Composite material", "Polymer", "Epoxy", "Nanocomposite",
        "Corrosion inhibitor", "Coating", "Tribology", "Lubricant",
        "Reinforcement (composite)", "Percolation theory", "Rheology",
        "Fiber-reinforced composite", "Carbon fiber reinforced polymer",
        "Matrix (composite)", "Laminate", "Prepreg", "Filler (materials)",
        "Dispersant", "Barrier coating", "Anti-corrosion", "Galvanization",
        "Powder coating", "Electroplating", "Anodizing", "Paint",
        "Primer (paint)", "Sealant", "Adhesive", "Self-healing material",
        "Superhydrophobic coating", "Antifouling", "Flame retardant",
        "Thermal barrier coating",
    ],
    "Photonics and optics": [
        "Photonics", "Optoelectronics", "Plasmon", "Saturable absorber",
        "Mode locking", "Nonlinear optics", "Terahertz radiation",
        "Optical modulator", "Light-emitting diode", "Absorbance", "Laser",
        "Fiber laser", "Ultrashort pulse", "Photoluminescence",
        "Fluorescence", "Raman scattering", "Optical fiber", "Waveguide",
        "Photonic crystal", "Metamaterial", "Infrared", "Ultraviolet",
        "Visible spectrum", "Refractive index", "Transmittance",
        "Reflectance", "Beer–Lambert law", "Electroluminescence",
        "Photovoltaic effect", "Quantum efficiency", "Responsivity",
        "Noise-equivalent power", "Spectroscopy", "Interferometry",
        "Holography", "Polarization (waves)", "Birefringence",
        "Surface plasmon polariton", "Photonic integrated circuit",
        "Optical communication", "Photodiode", "Avalanche photodiode",
        "Charge-coupled device", "Image sensor", "Night vision", "Lidar",
    ],
    "Energy conversion": [
        "Solar cell", "Perovskite solar cell", "Dye-sensitized solar cell",
        "Photocatalysis", "Electrocatalyst", "Oxygen reduction reaction",
        "Hydrogen evolution reaction", "Water splitting", "Fuel cell",
        "Proton-exchange membrane fuel cell", "Thermoelectric effect",
        "Hydrogen storage", "Electrolysis of water", "Photovoltaics",
        "Solar panel", "Organic solar cell", "Tandem solar cell",
        "Quantum dot solar cell", "Thermophotovoltaic",
        "Thermoelectric generator", "Seebeck coefficient", "Figure of merit",
        "Piezoelectric sensor", "Energy harvesting", "Triboelectric effect",
        "Nanogenerator", "Microbial fuel cell", "Solid oxide fuel cell",
        "Alkaline fuel cell", "Electrolyser", "Green hydrogen",
        "Carbon dioxide reduction", "Artificial photosynthesis",
        "Photoelectrochemical cell", "Overpotential",
    ],
    "Biomedical and safety": [
        "Drug delivery", "Tissue engineering", "Biocompatibility",
        "Cytotoxicity", "Antimicrobial", "Photothermal therapy", "Bioimaging",
        "Nanotoxicology", "Reactive oxygen species", "Biodegradation",
        "Nanoparticle", "Biomaterial", "Scaffold (tissue engineering)",
        "Hydrogel", "Wound healing", "Biosensor", "Theranostics",
        "Hyperthermia therapy", "Magnetic resonance imaging",
        "Contrast agent", "Controlled release", "Pharmacokinetics",
        "In vitro", "In vivo", "Toxicity", "Lethal dose",
        "Inhalation exposure", "Occupational exposure limit",
        "Clinical trial", "Medical device", "Regulatory approval",
    ],
    "Mechanics and structure": [
        "Elastic modulus", "Fracture toughness", "Stress (mechanics)",
        "Strain (mechanics)", "Buckling", "Crystallographic defect",
        "Grain boundary", "Dislocation", "Wrinkle", "Surface energy",
        "Thermal expansion", "Deformation (engineering)",
        "Plasticity (physics)", "Viscoelasticity", "Poisson's ratio",
        "Shear modulus", "Bulk modulus", "Hooke's law", "Beam (structure)",
        "Vibration", "Resonance", "Impact (mechanics)", "Residual stress",
        "Anisotropy", "Isotropy", "Stacking fault", "Vacancy defect",
        "Interstitial defect", "Point defect", "Stone–Wales defect",
    ],
    "Quantum and magnetism": [
        "Quantum Hall effect", "Superconductivity", "Topological insulator",
        "Spintronics", "Magnetoresistance", "Berry phase",
        "Landau quantization", "Weak localization", "Moire pattern",
        "Twistronics", "Fermi level", "Brillouin zone", "Graphene nanoribbon",
    ],
    "Manufacturing and scale": [
        "Roll-to-roll processing", "Scalability", "Quality control",
        "Chemical vapor deposition", "Screen printing", "Inkjet printing",
        "Spray coating", "Supply chain", "Technology readiness level",
        "Life-cycle assessment", "Graphene production", "Chemical plant",
        "Reactor", "Fluidized bed", "Mixing (process engineering)",
        "Milling (machining)", "Dispersion (chemistry)", "Slurry", "Ink",
        "Rheology modifier", "Shelf life", "Packaging", "Traceability",
        "Batch number", "Specification (technical standard)", "Certification",
        "Benchmarking", "Cost reduction", "Vertical integration",
    ],
    "Measuring and characterisation": [
        "X-ray crystallography", "Raman spectroscopy",
        "Scanning electron microscope", "Transmission electron microscopy",
        "X-ray photoelectron spectroscopy", "Atomic force microscopy",
        "Cyclic voltammetry", "Dielectric spectroscopy",
        "Thermogravimetric analysis", "Four-terminal sensing",
        "Energy-dispersive X-ray spectroscopy", "Powder diffraction",
        "Nuclear magnetic resonance spectroscopy",
        "Ultraviolet–visible spectroscopy", "Microscopy",
        "Optical microscope", "Electron microscope",
        "Scanning transmission electron microscopy",
        "Selected area diffraction", "Electron diffraction",
        "Small-angle X-ray scattering", "Differential scanning calorimetry",
        "Mass spectrometry", "Gas chromatography",
        "Inductively coupled plasma mass spectrometry",
        "Electrochemical impedance spectroscopy", "Chronoamperometry",
        "Galvanostatic intermittent titration technique",
        "Brunauer–Emmett–Teller theory", "Dynamic light scattering",
        "Zeta potential", "Profilometer", "Ellipsometry",
        "Hall effect measurement", "Van der Pauw method",
        "Laser flash analysis", "Nanoindentation", "Uncertainty",
        "Measurement uncertainty", "Accuracy and precision",
        "Calibration curve", "Standard deviation", "Significant figures",
    ],
    "Nanotechnology and nanoscale": [
        "Nanotechnology", "Nanoscience", "Nanomaterials", "Nanoparticle",
        "Nanostructure", "Nanowire", "Nanorod", "Nanoshell", "Nanocluster",
        "Quantum dot", "Quantum confinement", "Nanoelectronics",
        "Nanoelectromechanical systems", "Microelectromechanical systems",
        "Nanomedicine", "Nanorobotics", "Nanolithography",
        "Electron-beam lithography", "Dip-pen nanolithography",
        "Self-assembly", "Molecular self-assembly", "Colloid", "Surfactant",
        "Sonication", "Langmuir–Blodgett film", "Thin film",
        "Scanning tunneling microscope", "Scanning probe microscopy",
        "Surface-to-volume ratio", "Brownian motion", "Van der Waals force",
        "Nanotoxicology", "Nanofluid", "Nanoporous material",
        "Molecular nanotechnology", "National Nanotechnology Initiative",
    ],
    "Semiconductor technology": [
        "Semiconductor device", "Semiconductor device fabrication",
        "Wafer (electronics)", "Photolithography",
        "Etching (microfabrication)", "Ion implantation",
        "Czochralski method", "Clean room", "p–n junction", "MOSFET", "CMOS",
        "Bipolar junction transistor", "Diode", "Logic gate",
        "Microprocessor", "Very Large Scale Integration",
        "Dynamic random-access memory", "Flash memory", "Memristor",
        "Resistive random-access memory", "Non-volatile memory",
        "Gallium nitride", "Gallium arsenide", "Silicon carbide",
        "Wide-bandgap semiconductor", "Heterojunction", "Quantum well",
        "Charge carrier", "Hole (physics)", "Fermi–Dirac statistics",
        "Electronic band structure", "Direct and indirect band gaps",
        "Effective mass (solid-state physics)", "Mean free path",
        "Subthreshold conduction", "Threshold voltage", "Transconductance",
        "On–off ratio", "Electromigration", "Semiconductor industry",
    ],
    "Displays and flexible devices": [
        "Display device", "Liquid-crystal display", "OLED",
        "Active-matrix OLED", "Electronic paper", "Quantum dot display",
        "MicroLED", "Flexible display", "Flexible electronics",
        "Stretchable electronics", "Rollable display", "Foldable smartphone",
        "Touchscreen", "Capacitive sensing", "Thin-film transistor",
        "Transparent conducting film", "Indium tin oxide",
        "Organic electronics", "Organic semiconductor", "Conductive polymer",
        "PEDOT:PSS", "Polyimide", "Polyethylene terephthalate",
        "Inkjet printing", "Screen printing", "Printed electronics",
        "Roll-to-roll processing", "Wearable technology", "Electronic skin",
        "E-textiles", "Head-mounted display", "Backlight", "Pixel",
        "Colour depth", "Refresh rate", "Encapsulation (electronics)",
    ],
    "Materials engineering": [
        "Materials science", "Crystal structure", "Crystallography",
        "Unit cell", "Bravais lattice", "Miller index", "Phase diagram",
        "Phase transition", "Alloy", "Metallurgy", "Ceramic",
        "Ceramic engineering", "Polymer science", "Thermoplastic",
        "Thermosetting polymer", "Elastomer", "Glass", "Steel", "Aluminium",
        "Copper", "Titanium", "Heat treatment", "Quenching", "Sintering",
        "Powder metallurgy", "Hardness", "Toughness", "Ductility",
        "Brittleness", "Stress–strain curve", "Tensile testing",
        "Hardness test", "Specific strength", "Strength of materials",
        "Fracture mechanics", "Nondestructive testing", "Failure analysis",
        "Finite element method", "Density functional theory",
        "Molecular dynamics", "Computational chemistry",
        "High-throughput screening", "Materials Genome Initiative",
        "Porosity", "Density", "Viscosity", "Melting point",
        "Glass transition", "Surface science", "Wetting", "Contact angle",
        "Adhesion", "Friction", "Wear", "Hydrophobe", "Hydrophile",
    ],
    "Industry, production and standards": [
        "Mass production", "Manufacturing", "Industrial processes",
        "Assembly line", "Process engineering", "Chemical engineering",
        "Unit operation", "Pilot plant", "Batch production",
        "Continuous production", "Lean manufacturing", "Six Sigma",
        "Statistical process control", "Quality control", "Quality assurance",
        "ISO 9000", "International Organization for Standardization",
        "ASTM International", "Standardization", "Technical standard",
        "Economies of scale", "Industry 4.0", "Automation", "Robotics",
        "Additive manufacturing", "3D printing", "Injection moulding",
        "Extrusion", "Calendering", "Spray coating", "Dip-coating",
        "Supply chain management", "Logistics", "Bill of materials",
        "Yield (chemistry)", "Throughput", "Overall equipment effectiveness",
        "Occupational safety and health", "Safety data sheet",
        "Personal protective equipment", "Risk assessment",
        "Life-cycle assessment", "Circular economy", "Recycling",
        "Waste management", "Industrial symbiosis",
    ],
    "Energy systems and markets": [
        "Energy", "Energy storage", "Grid energy storage", "Electrical grid",
        "Smart grid", "Electric power", "Power electronics", "Inverter",
        "Transformer", "Capacitor", "Renewable energy", "Solar power",
        "Wind power", "Hydroelectricity", "Nuclear power", "Biofuel",
        "Electric vehicle", "Battery electric vehicle",
        "Hybrid electric vehicle", "Charging station", "Range anxiety",
        "Hydrogen economy", "Hydrogen production", "Hydrogen storage",
        "Energy efficiency", "Energy density", "Peak demand",
        "Levelized cost of electricity", "Greenhouse gas", "Carbon footprint",
        "Climate change mitigation", "Carbon neutrality", "Energy transition",
        "Energy security", "Critical mineral raw materials",
    ],
    "Commercialisation and research practice": [
        "Commercialization", "Technology transfer",
        "Technology readiness level", "Research and development",
        "Innovation", "Diffusion of innovations", "Patent",
        "Intellectual property", "Trade secret", "Licensing",
        "Startup company", "Venture capital", "Spin-off (company)",
        "Business model", "Market analysis", "Cost–benefit analysis",
        "Return on investment", "Scientific method", "Peer review",
        "Open access", "Preprint", "Reproducibility", "Replication crisis",
        "Scientific literature", "Systematic review", "Meta-analysis",
        "Bibliometrics", "Citation", "Digital object identifier",
        "Grant (money)", "Horizon Europe", "Graphene Flagship",
        "Regulation (European Union)",
        "Registration, Evaluation, Authorisation and Restriction of Chemicals",
    ],
}

COMPOUNDS = [
    "lithium hexafluorophosphate", "lithium bis(trifluoromethanesulfonyl)imide",
    "lithium perchlorate", "lithium tetrafluoroborate", "sodium perchlorate",
    "sodium hexafluorophosphate", "ethylene carbonate", "dimethyl carbonate",
    "diethyl carbonate", "propylene carbonate", "ethyl methyl carbonate",
    "1,3-dioxolane", "1,2-dimethoxyethane", "fluoroethylene carbonate",
    "vinylene carbonate", "lithium iron phosphate", "lithium cobalt oxide",
    "lithium titanate", "lithium sulfide", "sulfur", "silicon", "graphite",
    "tin dioxide", "titanium dioxide", "manganese dioxide",
    "iron(III) oxide", "cobalt(II,III) oxide", "molybdenum disulfide",
    "vanadium pentoxide", "zinc sulfate", "potassium hydroxide",
    "sulfuric acid", "N-methyl-2-pyrrolidone", "polyvinylidene fluoride",
    "carboxymethyl cellulose", "styrene-butadiene rubber", "sodium alginate",
    "lithium nitrate", "zinc oxide", "nickel(II) oxide",
]

PROPS = ("MolecularFormula,MolecularWeight,CanonicalSMILES,IUPACName,"
         "XLogP,ExactMass,Charge")


def get(session, url, params=None):
    """One request, paced and retried. Returns the response or None."""
    for attempt in range(1, MAX_RETRY + 1):
        try:
            r = session.get(url, params=params, timeout=40)
        except requests.RequestException:
            time.sleep(PACE * attempt)
            continue
        if r.status_code == 200:
            return r
        if r.status_code == 404:
            return None
        if r.status_code in (429, 503):
            wait = float(r.headers.get("Retry-After") or (PACE * 3 * attempt))
            time.sleep(min(wait, 30))
            continue
        return None
    return None


def fetch_batch(session, titles):
    """Summaries for up to twenty titles in one request.

    The REST summary endpoint takes one title per call. A call costs around
    fifteen seconds from here, so nine hundred topics one at a time is a
    four-hour run that asks Wikipedia for nine hundred connections. The
    action API returns the same four fields - extract, short description,
    canonical URL, and whether the page is a disambiguation - for twenty
    titles at once.

    Returns {requested title: row data}. A title that is missing, a
    disambiguation page, or has no intro text is simply absent, which the
    caller counts as a miss.
    """
    params = {
        "action": "query", "format": "json", "formatversion": "2",
        "prop": "extracts|description|info|pageprops",
        "inprop": "url", "ppprop": "disambiguation",
        "exintro": "1", "explaintext": "1", "exlimit": str(len(titles)),
        "redirects": "1", "titles": "|".join(titles),
    }
    r = get(session, WIKI, params)
    if r is None:
        return {}
    try:
        data = r.json().get("query") or {}
    except ValueError:
        return {}

    # Wikipedia answers under the title it resolved to, so its two rewrite
    # maps are the only way back to the title that was asked for. Both run
    # from -> to; following them backwards needs them inverted, and a
    # cycle in them would otherwise hang the walk.
    back = {}
    for hop in (data.get("normalized") or []) + (data.get("redirects") or []):
        if hop.get("to") and hop.get("from"):
            back[hop["to"]] = hop["from"]

    def asked_as(final):
        seen = set()
        while final in back and final not in seen:
            seen.add(final)
            final = back[final]
        return final

    out = {}
    for page in data.get("pages") or []:
        props = page.get("pageprops") or {}
        if page.get("missing") or "disambiguation" in props:
            continue
        extract = (page.get("extract") or "").strip()
        if not extract:
            continue
        out[asked_as(page.get("title"))] = {
            "title": page.get("title") or "",
            "summary": extract,
            "description": page.get("description") or "",
            "url": page.get("canonicalurl") or page.get("fullurl") or "",
        }
    return out


def collect_concepts(conn, session, only=None, skip_existing=False):
    added = updated = 0
    failures = Counter()
    existing = {r[0] for r in conn.execute("SELECT slug FROM concepts")}
    held = {r[0] for r in conn.execute("SELECT title FROM concepts")}
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")

    for category, titles in TOPICS.items():
        if only and category not in only:
            continue
        # A re-run after the topic list grows should spend its requests on
        # what is missing. The slug is the page title with underscores, so
        # a title can be tested against it before anything is fetched;
        # a title that redirects elsewhere is only caught by the fetch.
        wanted = [t for t in titles if not (
            skip_existing and (t.replace(" ", "_") in existing or t in held))]

        for at in range(0, len(wanted), BATCH):
            group = wanted[at:at + BATCH]
            found = fetch_batch(session, group)
            time.sleep(PACE)
            for title in group:
                d = found.get(title)
                if not d:
                    failures[title] = 1
                    print(f"  miss  {title}", flush=True)
                    continue
                key = d["title"].replace(" ", "_")
                row = {
                    "slug": key,
                    "title": d["title"] or title,
                    "category": category,
                    "summary": d["summary"],
                    "description": d["description"],
                    "url": d["url"] or (
                        "https://en.wikipedia.org/wiki/"
                        + urllib.parse.quote(key, safe="")),
                    "source": "wikipedia",
                    "licence": "CC BY-SA 4.0",
                    "fetched_at": now,
                }
                conn.execute(
                    "INSERT INTO concepts(slug,title,category,summary,description,"
                    "url,source,licence,fetched_at) VALUES(?,?,?,?,?,?,?,?,?)"
                    " ON CONFLICT(slug) DO UPDATE SET title=excluded.title,"
                    " category=excluded.category, summary=excluded.summary,"
                    " description=excluded.description, url=excluded.url,"
                    " fetched_at=excluded.fetched_at",
                    [row[k] for k in ("slug", "title", "category", "summary",
                                      "description", "url", "source", "licence",
                                      "fetched_at")])
                if key in existing:
                    updated += 1
                else:
                    added += 1
                    existing.add(key)
                print(f"  ok    {row['title']}", flush=True)
            conn.commit()      # per batch: a long transaction locks the
    return added, updated, failures   # database for everyone else


def collect_compounds(conn, session):
    added = 0
    failures = Counter()
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    for name in COMPOUNDS:
        url = PUBCHEM + urllib.parse.quote(name) + f"/property/{PROPS}/JSON"
        r = get(session, url)
        time.sleep(0.4)
        if r is None:
            failures[name] = 1
            print(f"  miss  {name}", flush=True)
            continue
        try:
            props = r.json()["PropertyTable"]["Properties"][0]
        except (ValueError, KeyError, IndexError):
            failures[name] = 1
            continue
        cid = props.get("CID")
        conn.execute(
            "INSERT INTO compounds(cid,name,formula,molecular_weight,smiles,"
            "iupac_name,exact_mass,charge,url,source,licence,fetched_at)"
            " VALUES(?,?,?,?,?,?,?,?,?,?,?,?)"
            " ON CONFLICT(cid) DO UPDATE SET name=excluded.name,"
            " formula=excluded.formula, molecular_weight=excluded.molecular_weight,"
            " smiles=excluded.smiles, iupac_name=excluded.iupac_name,"
            " fetched_at=excluded.fetched_at",
            (cid, name, props.get("MolecularFormula"),
             props.get("MolecularWeight"), props.get("CanonicalSMILES"),
             props.get("IUPACName"), props.get("ExactMass"), props.get("Charge"),
             f"https://pubchem.ncbi.nlm.nih.gov/compound/{cid}",
             "pubchem", "public domain", now))
        conn.commit()
        added += 1
        print(f"  ok    {name}  {props.get('MolecularFormula')}", flush=True)
    return added, failures


def main():
    ap = argparse.ArgumentParser(description="Collect reference knowledge.")
    ap.add_argument("--db", default=None)
    ap.add_argument("--concepts-only", action="store_true")
    ap.add_argument("--compounds-only", action="store_true")
    ap.add_argument("--skip-existing", action="store_true",
                    help="only fetch topics not already stored")
    args = ap.parse_args()

    started = datetime.now(timezone.utc).isoformat(timespec="seconds")
    conn = db.init(args.db)
    session = requests.Session()
    session.headers.update({"User-Agent": UA, "Accept": "application/json"})

    c_add = c_upd = p_add = 0
    c_fail = p_fail = Counter()
    if not args.compounds_only:
        print(f"Concepts: {sum(len(v) for v in TOPICS.values())} topics")
        c_add, c_upd, c_fail = collect_concepts(
            conn, session, skip_existing=args.skip_existing)
    if not args.concepts_only:
        print(f"\nCompounds: {len(COMPOUNDS)} names")
        p_add, p_fail = collect_compounds(conn, session)

    finished = datetime.now(timezone.utc).isoformat(timespec="seconds")
    db.log_run(conn, "collect_knowledge", started, finished, c_add + p_add, c_upd,
               [{"topic": t} for t in list(c_fail) + list(p_fail)][:200])

    total_c = conn.execute("SELECT count(*) FROM concepts").fetchone()[0]
    total_p = conn.execute("SELECT count(*) FROM compounds").fetchone()[0]
    print(f"\nConcepts added {c_add}, updated {c_upd}, missed {len(c_fail)}")
    print(f"Compounds stored {p_add}, missed {len(p_fail)}")
    print(f"Totals: {total_c} concepts, {total_p} compounds")
    if c_fail:
        print("Missed topics: " + ", ".join(list(c_fail)[:25]))
    conn.close()


if __name__ == "__main__":
    main()
