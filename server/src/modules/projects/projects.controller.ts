import type { Request, Response } from 'express';
import { getRequestMeta } from '../../services/audit.service';
import { sendCreated, sendPaginated, sendSuccess } from '../../utils/apiResponse';
import { getParams, getQuery } from '../../utils/request';
import * as projectsService from './projects.service';
import type {
  CreateProjectBody,
  ListProjectsQuery,
  RemoveMembersBody,
  UpdateProjectBody,
  UpsertMembersBody,
} from './projects.validator';

const actorOf = (req: Request) => ({ id: req.user?.id ?? '', email: req.user?.email ?? '' });

export async function listProjectsController(req: Request, res: Response): Promise<void> {
  const { items, meta } = await projectsService.listProjects(getQuery<ListProjectsQuery>(req));
  sendPaginated(res, items, meta, 'Projects retrieved');
}

export async function myProjectsController(req: Request, res: Response): Promise<void> {
  sendSuccess(res, await projectsService.myProjects(req.user?.employeeId ?? null), 'Your projects');
}

export async function getProjectController(req: Request, res: Response): Promise<void> {
  const { id } = getParams<{ id: string }>(req);
  sendSuccess(res, await projectsService.getProjectById(id), 'Project retrieved');
}

export async function createProjectController(req: Request, res: Response): Promise<void> {
  const project = await projectsService.createProject(req.validated?.body as CreateProjectBody, actorOf(req), getRequestMeta(req));
  sendCreated(res, project, 'Project created');
}

export async function updateProjectController(req: Request, res: Response): Promise<void> {
  const { id } = getParams<{ id: string }>(req);
  const project = await projectsService.updateProject(id, req.validated?.body as UpdateProjectBody, actorOf(req), getRequestMeta(req));
  sendSuccess(res, project, 'Project updated');
}

export async function deleteProjectController(req: Request, res: Response): Promise<void> {
  const { id } = getParams<{ id: string }>(req);
  sendSuccess(res, await projectsService.deleteProject(id, actorOf(req), getRequestMeta(req)), 'Project removed');
}

export async function upsertMembersController(req: Request, res: Response): Promise<void> {
  const { id } = getParams<{ id: string }>(req);
  const project = await projectsService.upsertMembers(id, req.validated?.body as UpsertMembersBody, actorOf(req), getRequestMeta(req));
  sendSuccess(res, project, 'Project members saved');
}

export async function removeMembersController(req: Request, res: Response): Promise<void> {
  const { id } = getParams<{ id: string }>(req);
  const project = await projectsService.removeMembers(id, req.validated?.body as RemoveMembersBody, actorOf(req), getRequestMeta(req));
  sendSuccess(res, project, 'Project members removed');
}
