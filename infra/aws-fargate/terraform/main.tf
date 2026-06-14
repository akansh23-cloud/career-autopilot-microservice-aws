data "aws_caller_identity" "current" {}
data "aws_availability_zones" "available" { state = "available" }

locals {
  name_prefix = "${var.project}-${var.environment}"
  namespace   = "career-autopilot.local"
  azs         = slice(data.aws_availability_zones.available.names, 0, 2)
  ecr_prefix  = var.project

  internal_service_urls = {
    MONOLITH_URL                    = "http://monolith.${local.namespace}:3000"
    AUTH_SERVICE_URL                = "http://auth-service.${local.namespace}:4001"
    PROFILE_SERVICE_URL             = "http://profile-service.${local.namespace}:4002"
    RESUME_SERVICE_URL              = "http://resume-service.${local.namespace}:4003"
    JOBS_SERVICE_URL                = "http://jobs-service.${local.namespace}:4004"
    TRACKER_SERVICE_URL             = "http://tracker-service.${local.namespace}:4005"
    PROJECT_SERVICE_URL             = "http://project-service.${local.namespace}:4006"
    MARKETPLACE_SERVICE_URL         = "http://marketplace-service.${local.namespace}:4007"
    PATENT_SERVICE_URL              = "http://patent-service.${local.namespace}:4008"
    CAREER_INTELLIGENCE_SERVICE_URL = "http://career-intelligence-service.${local.namespace}:4009"
    OUTREACH_SERVICE_URL            = "http://outreach-service.${local.namespace}:4010"
    INTEGRATIONS_SERVICE_URL        = "http://integrations-service.${local.namespace}:4011"
    BILLING_SERVICE_URL             = "http://billing-service.${local.namespace}:4012"
    SUPPORT_SERVICE_URL             = "http://support-service.${local.namespace}:4013"
    ADMIN_OPS_SERVICE_URL           = "http://admin-ops-service.${local.namespace}:4014"
    NOTIFICATION_SERVICE_URL        = "http://notification-service.${local.namespace}:4015"
    AI_ORCHESTRATOR_SERVICE_URL     = "http://ai-orchestrator-service.${local.namespace}:4016"
  }

  services = {
    bff = { kind = "bff", port = 8080, health = "/health", cpu = 512, memory = 1024, desired = 2, discovery = false }
    monolith = { kind = "service", port = 3000, health = "/health", cpu = 512, memory = 1024, desired = 1, discovery = true }
    auth-service = { kind = "service", port = 4001, health = "/healthz", cpu = 256, memory = 512, desired = 1, discovery = true }
    profile-service = { kind = "service", port = 4002, health = "/healthz", cpu = 256, memory = 512, desired = 1, discovery = true }
    resume-service = { kind = "service", port = 4003, health = "/healthz", cpu = 512, memory = 1024, desired = 1, discovery = true }
    jobs-service = { kind = "service", port = 4004, health = "/healthz", cpu = 512, memory = 1024, desired = 1, discovery = true }
    tracker-service = { kind = "service", port = 4005, health = "/healthz", cpu = 256, memory = 512, desired = 1, discovery = true }
    project-service = { kind = "service", port = 4006, health = "/healthz", cpu = 512, memory = 1024, desired = 1, discovery = true }
    marketplace-service = { kind = "service", port = 4007, health = "/healthz", cpu = 256, memory = 512, desired = 1, discovery = true }
    patent-service = { kind = "service", port = 4008, health = "/healthz", cpu = 512, memory = 1024, desired = 1, discovery = true }
    career-intelligence-service = { kind = "service", port = 4009, health = "/healthz", cpu = 512, memory = 1024, desired = 1, discovery = true }
    outreach-service = { kind = "service", port = 4010, health = "/healthz", cpu = 256, memory = 512, desired = 1, discovery = true }
    integrations-service = { kind = "service", port = 4011, health = "/healthz", cpu = 256, memory = 512, desired = 1, discovery = true }
    billing-service = { kind = "service", port = 4012, health = "/healthz", cpu = 256, memory = 512, desired = 1, discovery = true }
    support-service = { kind = "service", port = 4013, health = "/healthz", cpu = 256, memory = 512, desired = 1, discovery = true }
    admin-ops-service = { kind = "service", port = 4014, health = "/healthz", cpu = 256, memory = 512, desired = 1, discovery = true }
    notification-service = { kind = "service", port = 4015, health = "/healthz", cpu = 256, memory = 512, desired = 1, discovery = true }
    ai-orchestrator-service = { kind = "service", port = 4016, health = "/healthz", cpu = 512, memory = 1024, desired = 1, discovery = true }
  }

  active_workers = {
    notification-worker = { kind = "worker", port = 0, health = "", cpu = 256, memory = 512, desired = 1, discovery = false }
    cleanup-worker      = { kind = "worker", port = 0, health = "", cpu = 256, memory = 512, desired = 1, discovery = false }
  }

  optional_workers = {
    ai-worker                 = { kind = "worker", port = 0, health = "", cpu = 256, memory = 512, desired = var.enable_optional_workers ? 1 : 0, discovery = false }
    document-parser-worker    = { kind = "worker", port = 0, health = "", cpu = 256, memory = 512, desired = var.enable_optional_workers ? 1 : 0, discovery = false }
    github-sync-worker        = { kind = "worker", port = 0, health = "", cpu = 256, memory = 512, desired = var.enable_optional_workers ? 1 : 0, discovery = false }
    job-refresh-worker        = { kind = "worker", port = 0, health = "", cpu = 256, memory = 512, desired = var.enable_optional_workers ? 1 : 0, discovery = false }
    job-verification-worker   = { kind = "worker", port = 0, health = "", cpu = 256, memory = 512, desired = var.enable_optional_workers ? 1 : 0, discovery = false }
    prior-art-worker          = { kind = "worker", port = 0, health = "", cpu = 256, memory = 512, desired = var.enable_optional_workers ? 1 : 0, discovery = false }
    project-package-worker    = { kind = "worker", port = 0, health = "", cpu = 256, memory = 512, desired = var.enable_optional_workers ? 1 : 0, discovery = false }
    resume-analysis-worker    = { kind = "worker", port = 0, health = "", cpu = 256, memory = 512, desired = var.enable_optional_workers ? 1 : 0, discovery = false }
    resume-export-worker      = { kind = "worker", port = 0, health = "", cpu = 256, memory = 512, desired = var.enable_optional_workers ? 1 : 0, discovery = false }
    starter-pack-worker       = { kind = "worker", port = 0, health = "", cpu = 256, memory = 512, desired = var.enable_optional_workers ? 1 : 0, discovery = false }
  }

  components         = merge(local.services, local.active_workers, local.optional_workers)
  discovery_services = { for k, v in local.services : k => v if v.discovery }

  common_env = {
    NODE_ENV         = "production"
    FRONTEND_ORIGIN  = var.frontend_origin
    ALLOWED_ORIGINS  = var.allowed_origins
    COOKIE_SECURE    = "1"
    COOKIE_SAMESITE  = "none"
    FORCE_MONOLITH   = "0"
    ALLOW_DEV_LOGIN  = "0"
  }
}

# ---------------- networking ----------------
resource "aws_vpc" "this" {
  cidr_block           = "10.42.0.0/16"
  enable_dns_hostnames = true
  enable_dns_support   = true

  tags = { Name = "${local.name_prefix}-vpc" }
}

resource "aws_internet_gateway" "this" {
  vpc_id = aws_vpc.this.id
  tags   = { Name = "${local.name_prefix}-igw" }
}

resource "aws_subnet" "public" {
  for_each                = { for idx, az in local.azs : idx => az }
  vpc_id                  = aws_vpc.this.id
  availability_zone       = each.value
  cidr_block              = cidrsubnet(aws_vpc.this.cidr_block, 8, tonumber(each.key) + 1)
  map_public_ip_on_launch = true
  tags                    = { Name = "${local.name_prefix}-public-${each.key}" }
}

resource "aws_subnet" "private" {
  for_each          = { for idx, az in local.azs : idx => az }
  vpc_id            = aws_vpc.this.id
  availability_zone = each.value
  cidr_block        = cidrsubnet(aws_vpc.this.cidr_block, 8, tonumber(each.key) + 11)
  tags              = { Name = "${local.name_prefix}-private-${each.key}" }
}

resource "aws_route_table" "public" {
  vpc_id = aws_vpc.this.id
  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.this.id
  }
  tags = { Name = "${local.name_prefix}-public-rt" }
}

resource "aws_route_table_association" "public" {
  for_each       = aws_subnet.public
  subnet_id      = each.value.id
  route_table_id = aws_route_table.public.id
}

resource "aws_eip" "nat" {
  domain = "vpc"
  tags   = { Name = "${local.name_prefix}-nat-eip" }
}

resource "aws_nat_gateway" "this" {
  allocation_id = aws_eip.nat.id
  subnet_id     = values(aws_subnet.public)[0].id
  tags          = { Name = "${local.name_prefix}-nat" }
  depends_on    = [aws_internet_gateway.this]
}

resource "aws_route_table" "private" {
  vpc_id = aws_vpc.this.id
  route {
    cidr_block     = "0.0.0.0/0"
    nat_gateway_id = aws_nat_gateway.this.id
  }
  tags = { Name = "${local.name_prefix}-private-rt" }
}

resource "aws_route_table_association" "private" {
  for_each       = aws_subnet.private
  subnet_id      = each.value.id
  route_table_id = aws_route_table.private.id
}

# ---------------- security groups ----------------
resource "aws_security_group" "alb" {
  name        = "${local.name_prefix}-alb-sg"
  description = "Public ALB ingress"
  vpc_id      = aws_vpc.this.id

  ingress {
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  ingress {
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_security_group" "bff" {
  name        = "${local.name_prefix}-bff-sg"
  description = "BFF accepts only ALB traffic"
  vpc_id      = aws_vpc.this.id

  ingress {
    from_port       = 8080
    to_port         = 8080
    protocol        = "tcp"
    security_groups = [aws_security_group.alb.id]
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_security_group" "services" {
  name        = "${local.name_prefix}-services-sg"
  description = "Private microservices"
  vpc_id      = aws_vpc.this.id

  ingress {
    from_port       = 0
    to_port         = 65535
    protocol        = "tcp"
    security_groups = [aws_security_group.bff.id]
  }

  ingress {
    from_port = 0
    to_port   = 65535
    protocol  = "tcp"
    self      = true
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_security_group" "workers" {
  name        = "${local.name_prefix}-workers-sg"
  description = "Workers have no inbound access"
  vpc_id      = aws_vpc.this.id

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

# ---------------- ECR ----------------
resource "aws_ecr_repository" "repo" {
  for_each             = local.components
  name                 = "${local.ecr_prefix}/${each.key}"
  image_tag_mutability = "MUTABLE"
  image_scanning_configuration { scan_on_push = true }
  encryption_configuration { encryption_type = "AES256" }
}

# ---------------- logs / secrets / iam ----------------
resource "aws_cloudwatch_log_group" "component" {
  for_each          = local.components
  name              = "/ecs/${local.name_prefix}/${each.key}"
  retention_in_days = 14
}

resource "aws_secretsmanager_secret" "app" {
  name                    = "/${var.project}/${var.environment}/app-secrets"
  recovery_window_in_days = 7
}

resource "aws_secretsmanager_secret_version" "app" {
  secret_id     = aws_secretsmanager_secret.app.id
  secret_string = var.secrets_json
}

resource "aws_iam_role" "execution" {
  name = "${local.name_prefix}-ecs-execution-role"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{ Effect = "Allow", Principal = { Service = "ecs-tasks.amazonaws.com" }, Action = "sts:AssumeRole" }]
  })
}

resource "aws_iam_role_policy_attachment" "execution_managed" {
  role       = aws_iam_role.execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

resource "aws_iam_role_policy" "execution_secrets" {
  role = aws_iam_role.execution.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["secretsmanager:GetSecretValue"]
      Resource = [aws_secretsmanager_secret.app.arn]
    }]
  })
}

resource "aws_iam_role" "task" {
  name = "${local.name_prefix}-ecs-task-role"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{ Effect = "Allow", Principal = { Service = "ecs-tasks.amazonaws.com" }, Action = "sts:AssumeRole" }]
  })
}

# ---------------- service discovery ----------------
resource "aws_service_discovery_private_dns_namespace" "this" {
  name        = local.namespace
  description = "Career Autopilot private service discovery"
  vpc         = aws_vpc.this.id
}

resource "aws_service_discovery_service" "service" {
  for_each = local.discovery_services
  name     = each.key

  dns_config {
    namespace_id = aws_service_discovery_private_dns_namespace.this.id
    dns_records { type = "A", ttl = 10 }
    routing_policy = "MULTIVALUE"
  }

  health_check_custom_config { failure_threshold = 1 }
}

# ---------------- load balancer ----------------
resource "aws_lb" "this" {
  name               = "${local.name_prefix}-alb"
  load_balancer_type = "application"
  internal           = false
  security_groups    = [aws_security_group.alb.id]
  subnets            = [for s in aws_subnet.public : s.id]
}

resource "aws_lb_target_group" "bff" {
  name        = "${local.name_prefix}-bff-tg"
  port        = 8080
  protocol    = "HTTP"
  target_type = "ip"
  vpc_id      = aws_vpc.this.id

  health_check {
    enabled             = true
    path                = "/health"
    matcher             = "200"
    interval            = 30
    timeout             = 5
    healthy_threshold   = 2
    unhealthy_threshold = 3
  }
}

resource "aws_lb_listener" "http_forward" {
  count             = var.certificate_arn == "" ? 1 : 0
  load_balancer_arn = aws_lb.this.arn
  port              = 80
  protocol          = "HTTP"

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.bff.arn
  }
}

resource "aws_lb_listener" "http_redirect" {
  count             = var.certificate_arn == "" ? 0 : 1
  load_balancer_arn = aws_lb.this.arn
  port              = 80
  protocol          = "HTTP"

  default_action {
    type = "redirect"
    redirect {
      port        = "443"
      protocol    = "HTTPS"
      status_code = "HTTP_301"
    }
  }
}

resource "aws_lb_listener" "https" {
  count             = var.certificate_arn == "" ? 0 : 1
  load_balancer_arn = aws_lb.this.arn
  port              = 443
  protocol          = "HTTPS"
  certificate_arn   = var.certificate_arn

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.bff.arn
  }
}

# ---------------- ECS ----------------
resource "aws_ecs_cluster" "this" {
  name = "${local.name_prefix}-cluster"

  setting {
    name  = "containerInsights"
    value = "enabled"
  }
}

resource "aws_ecs_task_definition" "component" {
  for_each                 = local.components
  family                   = "${local.name_prefix}-${each.key}"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = tostring(each.value.cpu)
  memory                   = tostring(each.value.memory)
  execution_role_arn       = aws_iam_role.execution.arn
  task_role_arn            = aws_iam_role.task.arn

  runtime_platform {
    operating_system_family = "LINUX"
    cpu_architecture        = "X86_64"
  }

  container_definitions = jsonencode([
    merge({
      name      = each.key
      image     = "${data.aws_caller_identity.current.account_id}.dkr.ecr.${var.aws_region}.amazonaws.com/${local.ecr_prefix}/${each.key}:${var.image_tag}"
      essential = true
      environment = concat(
        [for k, v in local.common_env : { name = k, value = v }],
        [{ name = "PORT", value = tostring(each.value.port) }],
        each.key == "bff" ? [for k, v in local.internal_service_urls : { name = k, value = v }] : []
      )
      secrets = [for key in var.secret_keys : {
        name      = key
        valueFrom = "${aws_secretsmanager_secret.app.arn}:${key}::"
      }]
      logConfiguration = {
        logDriver = "awslogs"
        options = {
          awslogs-group         = aws_cloudwatch_log_group.component[each.key].name
          awslogs-region        = var.aws_region
          awslogs-stream-prefix = each.key
        }
      }
    }, each.value.port == 0 ? {} : {
      portMappings = [{ containerPort = each.value.port, hostPort = each.value.port, protocol = "tcp" }]
      healthCheck = {
        command     = ["CMD-SHELL", "node -e \"fetch('http://127.0.0.1:${each.value.port}${each.value.health}').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))\""]
        interval    = 30
        timeout     = 5
        retries     = 3
        startPeriod = 60
      }
    })
  ])
}

resource "aws_ecs_service" "component" {
  for_each        = local.components
  name            = each.key
  cluster         = aws_ecs_cluster.this.id
  task_definition = aws_ecs_task_definition.component[each.key].arn
  desired_count   = each.value.desired
  launch_type     = "FARGATE"

  deployment_minimum_healthy_percent = each.value.desired <= 1 ? 0 : 50
  deployment_maximum_percent         = 200
  health_check_grace_period_seconds  = each.key == "bff" ? 60 : null

  network_configuration {
    subnets          = [for s in aws_subnet.private : s.id]
    assign_public_ip = false
    security_groups = [
      each.value.kind == "bff" ? aws_security_group.bff.id :
      each.value.kind == "worker" ? aws_security_group.workers.id :
      aws_security_group.services.id
    ]
  }

  dynamic "load_balancer" {
    for_each = each.key == "bff" ? [1] : []
    content {
      target_group_arn = aws_lb_target_group.bff.arn
      container_name   = "bff"
      container_port   = 8080
    }
  }

  dynamic "service_registries" {
    for_each = contains(keys(local.discovery_services), each.key) ? [1] : []
    content {
      registry_arn = aws_service_discovery_service.service[each.key].arn
    }
  }

  depends_on = [
    aws_lb_listener.http_forward,
    aws_lb_listener.http_redirect,
    aws_lb_listener.https
  ]
}
