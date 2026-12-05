import { cnDeploymentFilings } from '../deployment-filings'

// Pending labels are for local review; set showPending=false before publication.
export const cnFiling = {
  ...cnDeploymentFilings,
  showPending: true,
}
