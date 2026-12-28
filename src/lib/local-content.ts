import { JOBS, LAW_ARTICLES, RESOURCES } from "@/lib/mock-data";
import type { Job, LawArticle, Resource } from "@/lib/types";
import {
  filterLocalThenStatewide,
  locationMatchesMarket,
  type SeekerLocation,
} from "@/lib/user-profile";

function cityStateLabel(seeker: SeekerLocation): string {
  return `${seeker.city}, ${seeker.state}`;
}

function normalizeId(city: string): string {
  return city.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-") || "local";
}

export type StateAgencyLinks = {
  snapName: string;
  snapLink: string;
  snapContact: string;
  snapBlurb: string;
  workforceLink: string;
  workforceName: string;
};

export function agencyLinksFor(state: string): StateAgencyLinks {
  switch (state.toUpperCase()) {
    case "KY":
      return {
        snapName: "CHFS / kynect SNAP",
        snapLink: "https://kynect.ky.gov/benefits",
        snapContact: "kynect or local DCBS office",
        snapBlurb:
          "Kentucky CHFS / kynect handles SNAP applications. An interview may be required after you apply.",
        workforceLink: "https://kcc.ky.gov",
        workforceName: "Kentucky Career Center",
      };
    case "TN":
      return {
        snapName: "DHS / One DHS SNAP",
        snapLink:
          "https://www.tn.gov/humanservices/for-families/supplemental-nutrition-assistance-program-snap.html",
        snapContact: "Online or local DHS office",
        snapBlurb:
          "Tennessee DHS / One DHS handles SNAP applications. An interview may be required after you apply.",
        workforceLink: "https://www.jobs4tn.gov",
        workforceName: "American Job Center",
      };
    default: {
      const code = state.toUpperCase() || "your state";
      return {
        snapName: "SNAP / human services",
        snapLink: "https://www.fna.usda.gov/snap/state-directory",
        snapContact: "Your state human services office",
        snapBlurb: `Check your ${code} human services agency for SNAP applications. An interview may be required after you apply.`,
        workforceLink:
          "https://www.careeronestop.org/LocalHelp/AmericanJobCenters/find-american-job-centers.aspx",
        workforceName: "American Job Center",
      };
    }
  }
}

function localizeJobs(seeker: SeekerLocation): Job[] {
  const templates = JOBS.slice(0, 4);
  return templates.map((job, index) => ({
    ...job,
    id: `local-job-${normalizeId(seeker.city)}-${index + 1}`,
    employer: job.employer.replace(/Music City|Volunteer State|Cumberland/g, seeker.city),
    location: cityStateLabel(seeker),
    distance: `${(2.4 + index * 1.7).toFixed(1)} mi`,
    matchReasons: {
      ...job.matchReasons,
      transportation: `Within your search area around ${seeker.city}`,
    },
  }));
}

const HOTLINE_211: Resource = {
  id: "national-211",
  name: "211 — local help line",
  category: "Housing",
  location: "Nationwide",
  eligibility: "Anyone",
  contact: "Call 211",
  link: "https://www.211.org",
  summary: "Free referrals to shelter, housing, food and other local services.",
};

/** Official statewide starting points for any state. Nothing here is specific to a city. */
function stateResources(seeker: SeekerLocation): Resource[] {
  const agencies = agencyLinksFor(seeker.state);
  return [
    {
      id: "state-snap",
      name: agencies.snapName,
      category: "SNAP Benefits",
      location: `${seeker.state} (statewide)`,
      eligibility: "Income and household size based",
      contact: agencies.snapContact,
      link: agencies.snapLink,
      summary: "Where to apply for SNAP food benefits in your state.",
    },
    {
      id: "state-workforce",
      name: agencies.workforceName,
      category: "Local Incentives",
      location: `${seeker.state} (statewide)`,
      eligibility: "Job seekers; ask about reentry services",
      contact: "Find a center near you",
      link: agencies.workforceLink,
      summary: "Free job search help, training referrals and hiring events.",
    },
  ];
}

export type HelpLink = { title: string; detail: string; link: string; linkLabel: string };

/** Official places to find housing. We don't list individual homes: we can't verify them. */
export function housingHelpForSeeker(seeker: SeekerLocation): HelpLink[] {
  const listed = RESOURCES.filter(
    (r) => r.category === "Housing" && locationMatchesMarket(r.location, seeker)
  ).map((r) => ({ title: r.name, detail: r.summary, link: r.link, linkLabel: "Visit website" }));

  return [
    {
      title: "Call 211",
      detail: `Free and confidential. Ask about shelter, transitional and reentry housing near ${seeker.city}, and which programs accept people with a record.`,
      link: "https://www.211.org",
      linkLabel: "Open 211.org",
    },
    {
      title: "HUD: Find Shelter",
      detail: "Search the U.S. housing department's directory for shelter and housing help by location.",
      link: "https://www.hud.gov/findshelter",
      linkLabel: "Search HUD",
    },
    {
      title: "Sober living and treatment",
      detail: "FindTreatment.gov is the federal directory of treatment providers, who can refer you to recovery housing.",
      link: "https://findtreatment.gov",
      linkLabel: "Search providers",
    },
    ...listed,
  ];
}

/** Official places to find job fairs and workshops. We don't list events: we can't verify them. */
export function eventHelpForSeeker(seeker: SeekerLocation): HelpLink[] {
  const agencies = agencyLinksFor(seeker.state);
  return [
    {
      title: agencies.workforceName,
      detail: `Runs hiring events and free workshops. Ask for upcoming dates near ${seeker.city} and which employers are open to people with a record.`,
      link: agencies.workforceLink,
      linkLabel: "Find a center",
    },
    {
      title: "Call 211",
      detail: `Ask about reentry programs, support groups and legal clinics near ${seeker.city}.`,
      link: "https://www.211.org",
      linkLabel: "Open 211.org",
    },
  ];
}

export function jobsForSeeker(seeker: SeekerLocation): Job[] {
  const local = JOBS.filter((job) => locationMatchesMarket(job.location, seeker));
  if (local.length > 0) return local;
  return localizeJobs(seeker);
}

export function resourcesForSeeker(seeker: SeekerLocation): Resource[] {
  const matched = filterLocalThenStatewide(RESOURCES, seeker);
  const categories = new Set(matched.map((r) => r.category));
  return [
    ...matched,
    ...stateResources(seeker).filter((r) => !categories.has(r.category)),
    HOTLINE_211,
  ];
}

export function snapResourcesForSeeker(seeker: SeekerLocation): Resource[] {
  return resourcesForSeeker(seeker).filter((r) => r.category === "SNAP Benefits");
}

/** Law articles for the seeker's state plus national (US) pieces — never another state's law. */
export function lawArticlesForSeeker(seeker: SeekerLocation): LawArticle[] {
  const code = seeker.state.toUpperCase();
  const matched = LAW_ARTICLES.filter(
    (article) => !article.state || article.state === "US" || article.state === code
  );
  if (matched.some((a) => a.state === code)) return matched;

  // Generic state-named educational stubs when we don't have curated state articles yet.
  const stateLabel = seeker.state.toUpperCase();
  return [
    ...matched,
    {
      id: `law-rights-${code.toLowerCase()}`,
      title: `Rights after a felony conviction in ${stateLabel}`,
      category: "Rights after conviction",
      summary: `Educational overview for ${stateLabel} — not legal advice. Confirm details with a licensed attorney or legal aid.`,
      state: code,
    },
    {
      id: `law-expunge-${code.toLowerCase()}`,
      title: `Record relief / expungement basics in ${stateLabel}`,
      category: "Expungement",
      summary: `General factors that may apply in ${stateLabel}. Eligibility varies — talk to legal aid before filing.`,
      state: code,
    },
  ];
}

/** Dashboard next steps tailored to profile completion and local area. */
export function nextStepsForSeeker(
  seeker: SeekerLocation,
  opts: { completion: number; topJobTitle?: string }
): string[] {
  const remaining = Math.max(0, 100 - opts.completion);
  const steps = [
    remaining > 0
      ? `Complete your profile — ${remaining}% remaining`
      : `Keep your profile current for better matches near ${seeker.city}`,
  ];
  if (opts.topJobTitle) {
    steps.push(`Review and apply to ${opts.topJobTitle} near ${seeker.city}`);
  } else {
    steps.push(`Browse fair-chance jobs near ${seeker.city}, ${seeker.state}`);
  }
  steps.push(`Gather SNAP documents for ${seeker.state} benefits screening`);
  steps.push(`Ask your workforce center about hiring events near ${seeker.city}`);
  return steps;
}

/** Location-aware incentive blurbs for any city/state. */
export function incentivesForSeeker(seeker: SeekerLocation): { title: string; detail: string }[] {
  const agencies = agencyLinksFor(seeker.state);
  return [
    {
      title: "Employment incentives & training grants",
      detail: `Ask ${agencies.workforceName} near ${seeker.city} about WIOA training and reentry job programs.`,
    },
    {
      title: "Federal Work Opportunity Tax Credit (employers)",
      detail: "Employers may get a tax credit for hiring qualifying reentry applicants — useful talking point in interviews.",
    },
    {
      title: "Reentry nonprofit programs",
      detail: `Local nonprofits near ${seeker.city}, ${seeker.state} may offer mentoring, work clothes, or job placement.`,
    },
    {
      title: "Education support & GED scholarships",
      detail: `Adult education and GED options through workforce partners in ${seeker.state}.`,
    },
    {
      title: "Housing deposit assistance",
      detail: `Rental deposit or first-month help may be available via 211 or local housing navigators near ${seeker.city}.`,
    },
    {
      title: "Transportation vouchers",
      detail: `Interview and work-trip vouchers — ask workforce or transit staff near ${seeker.zip || seeker.city}.`,
    },
    {
      title: "Free legal clinic nights",
      detail: `Legal aid clinics in ${seeker.state} for record relief, licenses, and employment questions — not a guarantee of representation.`,
    },
    {
      title: "Sponsored coaching opportunities",
      detail: `Partner programs may cover coaching costs for justice-impacted job seekers in the ${seeker.city} area.`,
    },
  ];
}

/** Transit options named for the seeker's city; known systems when we have them. */
export function transportationForSeeker(
  seeker: SeekerLocation
): { title: string; detail: string }[] {
  const city = seeker.city;
  const key = city.trim().toLowerCase();
  const knownTransit: Record<string, { title: string; detail: string }> = {
    clarksville: {
      title: "Clarksville Transit System (CTS)",
      detail: "Local bus routes for work and interviews across Clarksville",
    },
    nashville: {
      title: "WeGo public transit",
      detail: "WeGo passes and reduced fares where available",
    },
    antioch: {
      title: "WeGo public transit",
      detail: "WeGo passes and reduced fares where available",
    },
    madison: {
      title: "WeGo public transit",
      detail: "WeGo passes and reduced fares where available",
    },
    "bowling green": {
      title: "GO bg Transit",
      detail: "Local bus routes for work and interviews in Bowling Green",
    },
    louisville: {
      title: "TARC public transit",
      detail: "Transit Authority of River City routes for work and interviews",
    },
    lexington: {
      title: "Lextran public transit",
      detail: "Local bus routes for work and interviews in Lexington",
    },
    memphis: {
      title: "MATA public transit",
      detail: "Memphis Area Transit Authority routes for work and interviews",
    },
  };

  const primary = knownTransit[key] ?? {
    title: `${city} public transit`,
    detail: `Local transit and reduced-fare options near ${city}, ${seeker.state}`,
  };

  // Things to ask about, not services we know exist nearby.
  return [
    primary,
    {
      title: "Ask about ride help",
      detail: "Workforce centers sometimes help with bus passes, gas or rides to interviews. Ask what is available.",
    },
    {
      title: "Call 211",
      detail: `Ask about transportation help near ${city}, such as car repair or bike programs.`,
    },
    {
      title: "License reinstatement",
      detail: `Ask the ${seeker.state} licensing agency or legal aid about fees and payment plans. See the Law Library.`,
    },
  ];
}
