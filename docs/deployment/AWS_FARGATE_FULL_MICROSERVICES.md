# Career Autopilot — AWS ECS Fargate Full Microservices Deployment

This package is prepared for a full AWS Fargate deployment of the extracted microservices.

## What runs by default

Default required runtime:

- `bff` — public gateway behind Application Load Balancer
- `monolith` — private fallback for routes that are still intentionally proxied
- all extracted HTTP services:
  - `auth-service`
  - `profile-service`
  - `resume-service`
  - `jobs-service`
  - `tracker-service`
  - `project-service`
  - `marketplace-service`
  - `patent-service`
  - `career-intelligence-service`
  - `outreach-service`
  - `integrations-service`
  - `billing-service`
  - `support-service`
  - `admin-ops-service`
  - `notification-service`
  - `ai-orchestrator-service`
- active workers:
  - `notification-worker`
  - `cleanup-worker`

Optional workers are included in the manifest and ECR build script, but Terraform keeps them at desired count `0` unless `enable_optional_workers = true`.

## Why the monolith is still included

This is still required for no-break deployment. The BFF route table has some routes intentionally pinned to the monolith, including legacy/fallback paths such as `/api/admin`, `/api/inspirations`, `/api/roadmaps`, and `/health`. Removing the monolith before those are extracted will break current behavior.

## Files added for AWS Fargate

```text
infra/aws-fargate/service-manifest.json
infra/aws-fargate/terraform/versions.tf
infra/aws-fargate/terraform/variables.tf
infra/aws-fargate/terraform/main.tf
infra/aws-fargate/terraform/outputs.tf
infra/aws-fargate/terraform/terraform.tfvars.example
scripts/aws-fargate/list-components.mjs
scripts/aws-fargate/build-push-all.sh
.github/workflows/deploy-ecs-fargate.yml
.dockerignore
legacy/monolith/.dockerignore
```

## Required GitHub repository secrets

Add these in GitHub → Settings → Secrets and variables → Actions:

```text
AWS_ROLE_TO_ASSUME
AWS_REGION
```

Recommended `AWS_REGION`:

```text
ap-south-1
```

Use GitHub OIDC with an AWS IAM role. Do not store long-lived AWS access keys in GitHub unless you are doing a temporary local test.

## Required AWS side values

Before first deployment:

1. Create/update `infra/aws-fargate/terraform/terraform.tfvars` from the example.
2. Set `frontend_origin` to your frontend domain.
3. Set `secrets_json` with at least:

```text
MONGODB_URI
SESSION_SECRET
JWT_SECRET
```

For OAuth/payment/AI/job/contact features, also set their provider keys.

## First-time deployment order

From repo root:

```bash
cd infra/aws-fargate/terraform
cp terraform.tfvars.example terraform.tfvars
# edit terraform.tfvars
terraform init
terraform plan
terraform apply
```

After Terraform creates ECR repositories and infrastructure:

```bash
cd ../../..
AWS_REGION=ap-south-1 IMAGE_TAG=latest ./scripts/aws-fargate/build-push-all.sh all
```

Then force ECS to pull the images:

```bash
aws ecs update-service --region ap-south-1 --cluster career-autopilot-prod-cluster --service bff --force-new-deployment
```

Repeat service update for each ECS service, or use the GitHub Actions workflow.

## MongoDB Atlas network access

Terraform output `nat_gateway_eip` is the outbound IP for private ECS tasks. Add that IP to MongoDB Atlas Network Access.

Do not use `0.0.0.0/0` for production except for short debugging.

## Health checks

Public BFF:

```text
http://<alb-dns-name>/health
```

Internal services:

```text
/healthz
/readyz
```

Legacy monolith:

```text
/health
```

## BFF service discovery URLs

Terraform injects these into the BFF:

```text
MONOLITH_URL=http://monolith.career-autopilot.local:3000
AUTH_SERVICE_URL=http://auth-service.career-autopilot.local:4001
PROFILE_SERVICE_URL=http://profile-service.career-autopilot.local:4002
RESUME_SERVICE_URL=http://resume-service.career-autopilot.local:4003
JOBS_SERVICE_URL=http://jobs-service.career-autopilot.local:4004
TRACKER_SERVICE_URL=http://tracker-service.career-autopilot.local:4005
PROJECT_SERVICE_URL=http://project-service.career-autopilot.local:4006
MARKETPLACE_SERVICE_URL=http://marketplace-service.career-autopilot.local:4007
PATENT_SERVICE_URL=http://patent-service.career-autopilot.local:4008
CAREER_INTELLIGENCE_SERVICE_URL=http://career-intelligence-service.career-autopilot.local:4009
OUTREACH_SERVICE_URL=http://outreach-service.career-autopilot.local:4010
INTEGRATIONS_SERVICE_URL=http://integrations-service.career-autopilot.local:4011
BILLING_SERVICE_URL=http://billing-service.career-autopilot.local:4012
SUPPORT_SERVICE_URL=http://support-service.career-autopilot.local:4013
ADMIN_OPS_SERVICE_URL=http://admin-ops-service.career-autopilot.local:4014
NOTIFICATION_SERVICE_URL=http://notification-service.career-autopilot.local:4015
AI_ORCHESTRATOR_SERVICE_URL=http://ai-orchestrator-service.career-autopilot.local:4016
```

## Cost control

This is not a free-tier deployment. To reduce cost for the first validation:

- set BFF desired count from `2` to `1` in Terraform locals
- keep optional workers disabled
- keep one NAT Gateway initially
- use MongoDB Atlas instead of self-hosting MongoDB
- reduce non-critical service memory after CloudWatch confirms stable usage

## Validation sequence

1. Confirm all ECS services show stable/running.
2. Open the ALB health URL from Terraform output.
3. Check CloudWatch logs for all services.
4. Verify BFF `/gateway/routes` shows service URLs, not localhost.
5. Test signup/login.
6. Test Resume OS, Jobs, Project OS, Patent OS, Support, Admin, Billing.
7. Only after this, configure domain + ACM HTTPS.
