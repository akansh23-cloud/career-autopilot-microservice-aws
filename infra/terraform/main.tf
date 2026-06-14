# Root composition (skeleton). Wire modules per environment via workspaces
# or per-env directories. ECR repositories should exist for: bff, monolith,
# each services/* and workers/* image that CI builds.
# module "vpc"        { source = "./modules/vpc" }
# module "eks"        { source = "./modules/eks" }
# module "ecr"        { source = "./modules/ecr" }
# module "s3"         { source = "./modules/s3" }          # uploads/exports
# module "elasticache"{ source = "./modules/elasticache" } # future shared cache/rate-limit store
# module "opensearch" { source = "./modules/opensearch" }  # future search/vector workloads
# module "secrets"    { source = "./modules/secrets" }     # SESSION_SECRET, provider keys
# module "cloudwatch" { source = "./modules/cloudwatch" }
# module "iam"        { source = "./modules/iam" }
# module "waf_alb"    { source = "./modules/waf-alb" }
