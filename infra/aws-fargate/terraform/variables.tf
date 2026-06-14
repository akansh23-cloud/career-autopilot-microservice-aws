variable "aws_region" {
  type        = string
  description = "AWS region for ECS Fargate deployment."
  default     = "ap-south-1"
}

variable "project" {
  type        = string
  description = "Project name prefix."
  default     = "career-autopilot"
}

variable "environment" {
  type        = string
  description = "Environment name."
  default     = "prod"
}

variable "image_tag" {
  type        = string
  description = "Docker image tag to deploy. GitHub Actions should pass the commit SHA."
  default     = "latest"
}

variable "frontend_origin" {
  type        = string
  description = "Frontend origin allowed by CORS, for example https://career-autopilot.vercel.app."
}

variable "allowed_origins" {
  type        = string
  description = "Optional comma-separated additional allowed origins."
  default     = ""
}

variable "secrets_json" {
  type        = string
  description = "Initial JSON for Secrets Manager. Use terraform.tfvars or set later in AWS console."
  sensitive   = true
  default     = "{}"
}

variable "secret_keys" {
  type        = list(string)
  description = "Secrets Manager JSON keys injected into tasks. Keep only keys that exist in secrets_json/app secret; missing JSON keys make ECS tasks fail."
  default = [
    "MONGODB_URI",
    "SESSION_SECRET",
    "JWT_SECRET"
  ]
}

variable "certificate_arn" {
  type        = string
  description = "Optional ACM certificate ARN. Leave blank for initial HTTP-only ALB test."
  default     = ""
}

variable "enable_optional_workers" {
  type        = bool
  description = "Run optional workers at desired count 1. Keep false for cost-controlled first deployment."
  default     = false
}
