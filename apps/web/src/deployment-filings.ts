type FilingConfig = {
  icp: { number: string } | null
  publicSecurity: { number: string; icon: `/${string}`; queryUrl: `https://beian.mps.gov.cn/${string}` } | null
}

export const icpFilingLookup = 'https://beian.miit.gov.cn/'

// Use only approved records and the official icon issued for this deployment.
export const cnDeploymentFilings: FilingConfig = {
  icp: null,
  publicSecurity: null,
}
